import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma, Role } from '../../generated/prisma/client';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { roles: true, provider: true } });
    if (!user) throw new NotFoundException('User not found');
    return { id: user.id, name: user.name, email: user.email, phone: user.phone, preferredLanguage: user.preferredLanguage, phoneVerifiedAt: user.phoneVerifiedAt, status: user.status, activeRole: user.activeRole, roles: user.roles.map((item) => item.role), provider: user.provider ? { id: user.provider.id, type: user.provider.type, status: user.provider.status, displayName: user.provider.displayName } : null, createdAt: user.createdAt };
  }

  async updateMe(userId: string, input: UpdateProfileDto) {
    try {
      return await this.prisma.user.update({ where: { id: userId }, data: { name: input.name, email: input.email, preferredLanguage: input.preferredLanguage }, select: { id: true, name: true, email: true, phone: true, preferredLanguage: true, activeRole: true, updatedAt: true } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Email address is already in use');
      throw error;
    }
  }

  async getRoles(userId: string) {
    const roles = await this.prisma.userRole.findMany({ where: { userId }, select: { role: true } });
    return { roles: roles.map((item) => item.role) };
  }

  async setActiveRole(userId: string, role: Role) {
    const held = await this.prisma.userRole.findUnique({ where: { userId_role: { userId, role } } });
    if (!held) throw new ForbiddenException('You do not hold this role');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { activeRole: role } }),
      this.prisma.auditLog.create({ data: { actorId: userId, action: 'ROLE_CHANGED', metadata: { role } } }),
    ]);
    return { activeRole: role };
  }
}
