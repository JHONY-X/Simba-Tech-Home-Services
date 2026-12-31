import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { Role, UserStatus } from '../../generated/prisma/client';

describe('authentication and roles', () => {
  let service: AuthService;
  let prisma: Record<string, any>;
  let jwt: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let config: { get: jest.Mock; getOrThrow: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      userRole: { findUnique: jest.fn(), findMany: jest.fn() },
      refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      otpCode: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn(), count: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(async (arg: unknown) => Array.isArray(arg) ? Promise.all(arg) : arg),
    };
    jwt = { signAsync: jest.fn().mockResolvedValueOnce('access').mockResolvedValueOnce('refresh'), verifyAsync: jest.fn() };
    config = { get: jest.fn((_key: string, fallback: unknown) => fallback), getOrThrow: jest.fn(() => 'a'.repeat(32)) };
    service = new AuthService(prisma as never, jwt as never, config as never);
  });

  it('registers and can log in after phone verification', async () => {
    const registeredUser = { id: 'u1', phone: '+251911234567', passwordHash: await argon2.hash('password123'), phoneVerifiedAt: null, status: UserStatus.ACTIVE, activeRole: Role.CUSTOMER, roles: [{ role: Role.CUSTOMER }] };
    prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(registeredUser).mockResolvedValueOnce({ ...registeredUser, phoneVerifiedAt: new Date() });
    prisma.user.create.mockResolvedValue({ id: 'u1' });
    prisma.otpCode.create.mockResolvedValue({});
    prisma.otpCode.findFirst.mockResolvedValue({ id: 'otp', codeHash: await argon2.hash('MOCK_OTP'), expiresAt: new Date(Date.now() + 30_000), attempts: 0, maxAttempts: 5 });
    const registered = await service.register({ name: 'Test User', phone: '0911234567', password: 'password123', preferredLanguage: 'EN', termsAccepted: true });
    expect(registered.message).toContain('Registration successful');
    expect(prisma.user.create.mock.calls[0][0].data.phone).toBe('+251911234567');
    await expect(service.verifyOtp('0911234567', 'MOCK_OTP')).resolves.toEqual({ message: 'Phone verified' });
    const result = await service.login('0911234567', 'password123');
    expect(result.accessToken).toBe('access');
    expect(result.refreshToken).toBe('refresh');
  });

  it('rejects a duplicate phone number', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1' });
    await expect(service.register({ name: 'Test User', phone: '+251911234567', password: 'password123', preferredLanguage: 'EN', termsAccepted: true })).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects an incorrect and an expired OTP', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1' });
    prisma.otpCode.findFirst.mockResolvedValue({ id: 'otp', codeHash: await argon2.hash('MOCK_OTP'), expiresAt: new Date(Date.now() + 30_000), attempts: 0, maxAttempts: 5 });
    await expect(service.verifyOtp('0911234567', 'wrong')).rejects.toBeInstanceOf(BadRequestException);
    prisma.otpCode.findFirst.mockResolvedValue({ id: 'otp', codeHash: await argon2.hash('MOCK_OTP'), expiresAt: new Date(Date.now() - 1), attempts: 0, maxAttempts: 5 });
    await expect(service.verifyOtp('0911234567', 'MOCK_OTP')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks unverified and suspended users from login', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', passwordHash: await argon2.hash('password123'), phoneVerifiedAt: null, status: UserStatus.ACTIVE, roles: [{ role: Role.CUSTOMER }] });
    await expect(service.login('0911234567', 'password123')).rejects.toBeInstanceOf(UnauthorizedException);
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', passwordHash: await argon2.hash('password123'), phoneVerifiedAt: new Date(), status: UserStatus.SUSPENDED, roles: [{ role: Role.CUSTOMER }] });
    await expect(service.login('0911234567', 'password123')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokes the refresh family when an old token is reused', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'u1', type: 'refresh', sid: 'family' });
    prisma.refreshToken.findUnique.mockResolvedValue({ familyId: 'family', revokedAt: new Date() });
    await expect(service.refresh('old-token')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { familyId: 'family', revokedAt: null } }));
  });

  it('logout revokes the session and stays idempotent', async () => {
    jwt.verifyAsync.mockResolvedValue({ type: 'refresh', sid: 'family' });
    await expect(service.logout('token')).resolves.toEqual({ message: 'Logged out' });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    jwt.verifyAsync.mockRejectedValue(new Error('bad token'));
    await expect(service.logout('invalid')).resolves.toEqual({ message: 'Logged out' });
  });

  it('forbids a role the user does not hold', async () => {
    const users = new UsersService(prisma as never);
    prisma.userRole.findUnique.mockResolvedValue(null);
    await expect(users.setActiveRole('u1', Role.ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('switches only to a held role and records the role change', async () => {
    const users = new UsersService(prisma as never);
    prisma.userRole.findUnique.mockResolvedValue({ userId: 'u1', role: Role.CUSTOMER });
    await expect(users.setActiveRole('u1', Role.CUSTOMER)).resolves.toEqual({ activeRole: Role.CUSTOMER });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });
});
