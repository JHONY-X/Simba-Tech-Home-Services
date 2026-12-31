import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID, createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.service';
import { Language, Role, UserStatus } from '../../generated/prisma/client';
import { RegisterDto } from './dto/register.dto';

type TokenPayload = { sub: string; phone: string; activeRole: Role; sid?: string; type: 'access' | 'refresh' };
const digest = (value: string): string => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly config: ConfigService) {}

  normalizePhone(input: string): string {
    const value = input.replace(/[\s()-]/g, '');
    if (/^0[97]\d{8}$/.test(value)) return `+251${value.slice(1)}`;
    if (/^\+251[97]\d{8}$/.test(value)) return value;
    throw new BadRequestException('Phone must be an Ethiopian mobile number beginning 09, 07, +2519 or +2517');
  }

  async register(input: RegisterDto): Promise<{ message: string }> {
    if (!input.termsAccepted) throw new BadRequestException('Terms must be accepted');
    const phone = this.normalizePhone(input.phone);
    if (await this.prisma.user.findUnique({ where: { phone }, select: { id: true } })) throw new ConflictException('Phone number is already registered');
    const user = await this.prisma.user.create({
      data: { name: input.name.trim(), phone, passwordHash: await argon2.hash(input.password), preferredLanguage: input.preferredLanguage ?? Language.EN, termsAcceptedAt: new Date(), roles: { create: { role: Role.CUSTOMER } } },
    });
    await this.createOtp(user.id, 'VERIFY_PHONE');
    await this.audit(user.id, 'USER_REGISTERED');
    return { message: 'Registration successful. Verify your phone to continue.' };
  }

  async verifyOtp(rawPhone: string, code: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { phone: this.normalizePhone(rawPhone) } });
    if (!user) throw new BadRequestException('Invalid or expired code');
    await this.consumeOtp(user.id, 'VERIFY_PHONE', code);
    await this.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date() } });
    return { message: 'Phone verified' };
  }

  async resendOtp(rawPhone: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { phone: this.normalizePhone(rawPhone) } });
    if (!user || user.phoneVerifiedAt) return { message: 'If the account can receive a code, one has been sent.' };
    const now = new Date();
    const cooldownMs = this.config.get<number>('OTP_RESEND_COOLDOWN_SECONDS', 60) * 1000;
    const latest = await this.prisma.otpCode.findFirst({ where: { userId: user.id, purpose: 'VERIFY_PHONE' }, orderBy: { sentAt: 'desc' } });
    if (latest && now.getTime() - latest.sentAt.getTime() < cooldownMs) throw new BadRequestException('Please wait before requesting another code');
    const windowStart = new Date(now.getTime() - 60 * 60 * 1000);
    const count = await this.prisma.otpCode.count({ where: { userId: user.id, purpose: 'VERIFY_PHONE', sentAt: { gte: windowStart } } });
    if (count >= this.config.get<number>('OTP_RESEND_LIMIT', 5)) throw new BadRequestException('OTP resend limit reached');
    await this.createOtp(user.id, 'VERIFY_PHONE');
    return { message: 'If the account can receive a code, one has been sent.' };
  }

  async login(rawPhone: string, password: string, ipAddress?: string) {
    const phone = this.normalizePhone(rawPhone);
    const user = await this.prisma.user.findUnique({ where: { phone }, include: { roles: true } });
    if (!user || !(await argon2.verify(user.passwordHash, password))) {
      await this.prisma.auditLog.create({ data: { actorId: user?.id, action: 'LOGIN_FAILED', ipAddress, metadata: { phone } } });
      throw new UnauthorizedException('Invalid phone or password');
    }
    if (!user.phoneVerifiedAt) throw new UnauthorizedException('Verify your phone before signing in');
    if (user.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Account is suspended');
    const roleList = user.roles.map((item) => item.role);
    const activeRole = roleList.includes(user.activeRole) ? user.activeRole : roleList[0];
    return this.issueTokens(user.id, phone, activeRole, roleList);
  }

  async refresh(token: string) {
    let payload: TokenPayload;
    try { payload = await this.jwt.verifyAsync<TokenPayload>(token, { secret: this.config.getOrThrow<string>('JWT_SECRET') }); }
    catch { throw new UnauthorizedException('Invalid refresh token'); }
    if (payload.type !== 'refresh' || !payload.sid) throw new UnauthorizedException('Invalid refresh token');
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: digest(token) } });
    if (!row || row.familyId !== payload.sid) throw new UnauthorizedException('Invalid refresh token');
    if (row.revokedAt) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Refresh token reuse detected; session revoked');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { roles: true } });
    if (!user || user.status !== UserStatus.ACTIVE || !user.phoneVerifiedAt) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Account cannot sign in');
    }
    const roles = user.roles.map((item) => item.role);
    const role = roles.includes(user.activeRole) ? user.activeRole : roles[0];
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(user.id, user.phone, role, roles, row.familyId);
  }

  async logout(token: string): Promise<{ message: string }> {
    try {
      const payload = await this.jwt.verifyAsync<TokenPayload>(token, { secret: this.config.getOrThrow<string>('JWT_SECRET') });
      if (payload.type === 'refresh' && payload.sid) await this.prisma.refreshToken.updateMany({ where: { familyId: payload.sid, revokedAt: null }, data: { revokedAt: new Date() } });
    } catch { /* logout stays idempotent */ }
    return { message: 'Logged out' };
  }

  async forgotPassword(rawPhone: string): Promise<{ message: string }> {
    let phone: string;
    try { phone = this.normalizePhone(rawPhone); } catch { return { message: 'If the account exists, reset instructions have been sent.' }; }
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (user && await this.canSendOtp(user.id, 'RESET_PASSWORD')) await this.createOtp(user.id, 'RESET_PASSWORD');
    return { message: 'If the account exists, reset instructions have been sent.' };
  }

  async resetPassword(rawPhone: string, code: string, password: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { phone: this.normalizePhone(rawPhone) } });
    if (!user) throw new BadRequestException('Invalid or expired code');
    await this.consumeOtp(user.id, 'RESET_PASSWORD', code);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(password) } });
      await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: user.id, action: 'PASSWORD_RESET' } });
    });
    return { message: 'Password reset successful' };
  }

  private async issueTokens(userId: string, phone: string, activeRole: Role, roles: Role[], familyId: string = randomUUID()) {
    const secret = this.config.getOrThrow<string>('JWT_SECRET');
    const accessToken = await this.jwt.signAsync({ sub: userId, phone, activeRole, roles, sid: familyId, type: 'access' }, { secret, expiresIn: this.config.get<string>('JWT_ACCESS_TTL', '15m') as `${number}${'s' | 'm' | 'h' | 'd'}` });
    const refreshSeconds = this.config.get<number>('JWT_REFRESH_TTL_DAYS', 30) * 86400;
    const refreshToken = await this.jwt.signAsync({ sub: userId, phone, activeRole, sid: familyId, type: 'refresh' }, { secret, expiresIn: refreshSeconds });
    await this.prisma.refreshToken.create({ data: { familyId, userId, tokenHash: digest(refreshToken), expiresAt: new Date(Date.now() + refreshSeconds * 1000) } });
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: this.config.get<string>('JWT_ACCESS_TTL', '15m'), user: { id: userId, phone, activeRole, roles } };
  }

  private async createOtp(userId: string, purpose: string): Promise<void> {
    const code = this.config.get<string>('OTP_MODE', 'mock') === 'mock' ? 'MOCK_OTP' : String(Math.floor(100000 + Math.random() * 900000));
    await this.prisma.otpCode.create({ data: { userId, purpose, codeHash: await argon2.hash(code), expiresAt: new Date(Date.now() + this.config.get<number>('OTP_TTL_MINUTES', 5) * 60_000) } });
  }

  private async consumeOtp(userId: string, purpose: string, code: string): Promise<void> {
    const otp = await this.prisma.otpCode.findFirst({ where: { userId, purpose, consumedAt: null }, orderBy: { sentAt: 'desc' } });
    if (!otp || otp.expiresAt <= new Date() || otp.attempts >= otp.maxAttempts) throw new BadRequestException('Invalid or expired code');
    const valid = await argon2.verify(otp.codeHash, code);
    if (!valid) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException('Invalid or expired code');
    }
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  }

  private async canSendOtp(userId: string, purpose: string): Promise<boolean> {
    const now = new Date();
    const latest = await this.prisma.otpCode.findFirst({ where: { userId, purpose }, orderBy: { sentAt: 'desc' } });
    if (latest && now.getTime() - latest.sentAt.getTime() < this.config.get<number>('OTP_RESEND_COOLDOWN_SECONDS', 60) * 1000) return false;
    const count = await this.prisma.otpCode.count({ where: { userId, purpose, sentAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) } } });
    return count < this.config.get<number>('OTP_RESEND_LIMIT', 5);
  }

  private async audit(actorId: string, action: string, ipAddress?: string): Promise<void> {
    await this.prisma.auditLog.create({ data: { actorId, action, ipAddress } });
  }
}
