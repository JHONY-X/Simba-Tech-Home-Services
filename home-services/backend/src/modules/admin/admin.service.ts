import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, ProviderStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ProviderQueryDto } from './dto/provider-query.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async listProviders(query: ProviderQueryDto) {
    const where = { ...(query.status ? { status: query.status } : {}), ...(query.type ? { type: query.type } : {}) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.provider.findMany({ where, include: { user: { select: { id: true, name: true, email: true, phone: true, createdAt: true } }, serviceAreas: true }, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
      this.prisma.provider.count({ where }),
    ]);
    return { items, page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) };
  }

  async getProvider(id: string) {
    const provider = await this.prisma.provider.findUnique({ where: { id }, include: { user: { select: { id: true, name: true, email: true, phone: true } }, documents: { select: { id: true, type: true, originalName: true, mimeType: true, sizeBytes: true, verifiedAt: true, createdAt: true } }, serviceAreas: true, availability: true } });
    if (!provider) throw new NotFoundException('Provider not found');
    return provider;
  }

  approve(providerId: string, adminId: string) {
    return this.transition(providerId, adminId, ProviderStatus.PENDING, ProviderStatus.APPROVED, 'PROVIDER_APPROVED');
  }

  reject(providerId: string, adminId: string, reason: string) {
    return this.transition(providerId, adminId, ProviderStatus.PENDING, ProviderStatus.REJECTED, 'PROVIDER_REJECTED', reason);
  }

  suspend(providerId: string, adminId: string, reason: string) {
    return this.transition(providerId, adminId, ProviderStatus.APPROVED, ProviderStatus.SUSPENDED, 'PROVIDER_SUSPENDED', reason);
  }

  private async transition(providerId: string, adminId: string, from: ProviderStatus, to: ProviderStatus, action: string, reason?: string) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId }, select: { id: true, userId: true, status: true, displayName: true } });
    if (!provider) throw new NotFoundException('Provider not found');
    if (provider.status !== from) throw new ConflictException(`Cannot change provider from ${provider.status} to ${to}`);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.provider.updateMany({ where: { id: providerId, status: from }, data: { status: to, reviewedById: adminId, reviewedAt: now, rejectionReason: to === ProviderStatus.REJECTED ? reason : null, suspensionReason: to === ProviderStatus.SUSPENDED ? reason : null } });
      if (!updated.count) throw new ConflictException('Provider status changed; reload and try again');
      await tx.auditLog.create({ data: { actorId: adminId, action, targetType: 'Provider', targetId: providerId, metadata: { from, to, reviewedAt: now.toISOString(), ...(reason ? { reason } : {}) } } });
      await tx.notification.create({ data: { userId: provider.userId, type: NotificationType.SYSTEM, title: `Provider ${to.toLowerCase()}`, body: reason ? `Your provider profile was ${to.toLowerCase()}: ${reason}` : `Your provider profile was ${to.toLowerCase()}` } });
    });
    return this.getProvider(providerId);
  }
}
