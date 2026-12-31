import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { Role, UserStatus } from '../../generated/prisma/client';

type AccessPayload = { sub: string; phone: string; activeRole: Role; roles?: Role[]; sid?: string; type: string };

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, private readonly prisma: PrismaService) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), ignoreExpiration: false, secretOrKey: config.getOrThrow<string>('JWT_SECRET') });
  }

  async validate(payload: AccessPayload) {
    if (payload.type !== 'access') throw new UnauthorizedException('Invalid access token');
    if (payload.sid) {
      const session = await this.prisma.refreshToken.findFirst({ where: { familyId: payload.sid, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true } });
      if (!session) throw new UnauthorizedException('Session has expired or been revoked');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { roles: true } });
    if (!user || user.status !== UserStatus.ACTIVE || !user.phoneVerifiedAt) throw new UnauthorizedException('Account cannot access this resource');
    const roles = user.roles.map((item) => item.role);
    const activeRole = roles.includes(user.activeRole) ? user.activeRole : roles[0];
    return { id: user.id, phone: user.phone, activeRole, roles };
  }
}
