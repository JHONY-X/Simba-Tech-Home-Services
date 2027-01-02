import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DocumentType, ProviderStatus, ProviderType, Role, UserStatus } from '../../generated/prisma/client';
import { StorageService } from '../storage/storage.service';
import { RegisterProviderDto } from './dto/register-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { ServiceAreaDto } from './dto/service-areas.dto';
import { AvailabilitySlotDto } from './dto/availability.dto';

@Injectable()
export class ProvidersService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async register(userId: string, type: ProviderType, input: RegisterProviderDto) {
    const role = type === ProviderType.COMPANY ? Role.COMPANY_OWNER : Role.INDIVIDUAL_PROVIDER;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true, phoneVerifiedAt: true } });
    if (!user || user.status !== UserStatus.ACTIVE || !user.phoneVerifiedAt) throw new ForbiddenException('An active, verified account is required');
    const existing = await this.prisma.provider.findUnique({ where: { userId } });
    if (existing && existing.status !== ProviderStatus.REJECTED) throw new ConflictException('A provider profile already exists');
    return this.prisma.$transaction(async (tx) => {
      const provider = existing
        ? await tx.provider.update({ where: { id: existing.id }, data: { type, displayName: input.displayName, description: input.description, status: ProviderStatus.PENDING, rejectionReason: null, reviewedAt: null, reviewedById: null } })
        : await tx.provider.create({ data: { userId, type, displayName: input.displayName, description: input.description, status: ProviderStatus.PENDING } });
      await tx.userRole.upsert({ where: { userId_role: { userId, role } }, update: {}, create: { userId, role } });
      await tx.user.update({ where: { id: userId }, data: { activeRole: role } });
      await tx.auditLog.create({ data: { actorId: userId, action: 'ROLE_CHANGED', targetType: 'User', targetId: userId, metadata: { role, source: 'provider_registration' } } });
      return provider;
    });
  }

  async getMine(userId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { userId }, include: { serviceAreas: true, documents: { select: { id: true, type: true, originalName: true, mimeType: true, sizeBytes: true, verifiedAt: true, createdAt: true } } } });
    if (!provider) throw new NotFoundException('Provider profile not found');
    return provider;
  }

  async updateMine(userId: string, input: UpdateProviderDto) {
    const provider = await this.prisma.provider.findUnique({ where: { userId }, select: { id: true, status: true } });
    if (!provider) throw new NotFoundException('Provider profile not found');
    const resubmitting = provider.status === ProviderStatus.REJECTED;
    return this.prisma.provider.update({ where: { id: provider.id }, data: { displayName: input.displayName, description: input.description, ...(resubmitting ? { status: ProviderStatus.PENDING, rejectionReason: null, reviewedAt: null, reviewedById: null } : {}) } });
  }

  async verification(userId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { userId }, include: { documents: { select: { id: true, type: true, originalName: true, mimeType: true, sizeBytes: true, verifiedAt: true, createdAt: true } } } });
    if (!provider) throw new NotFoundException('Provider profile not found');
    return { providerId: provider.id, status: provider.status, rejectionReason: provider.rejectionReason, documents: provider.documents };
  }

  async uploadDocument(userId: string, type: DocumentType, file: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('A file is required');
    if (file.size > this.storage.maxUploadBytes()) throw new PayloadTooLargeException('Document exceeds the upload size limit');
    const provider = await this.prisma.provider.findUnique({ where: { userId }, select: { id: true, type: true } });
    if (!provider) throw new NotFoundException('Provider profile not found');
    if (type === DocumentType.BUSINESS_LICENSE && provider.type !== ProviderType.COMPANY) throw new BadRequestException('Business licenses are only accepted for company providers');
    const asset = await this.storage.uploadPrivate(file.buffer, `provider-documents/${provider.id}`, file.originalname);
    return this.prisma.providerDocument.create({ data: { providerId: provider.id, type, privateKey: asset.fileId, originalName: file.originalname, mimeType: asset.mimeType, fileFormat: asset.format, sizeBytes: asset.sizeBytes } }).then(({ privateKey: _privateKey, ...document }) => document);
  }

  async documentUrl(userId: string, userRoles: Role[], documentId: string) {
    const document = await this.prisma.providerDocument.findUnique({ where: { id: documentId }, include: { provider: { select: { userId: true } } } });
    if (!document) throw new NotFoundException('Document not found');
    if (document.provider.userId !== userId && !userRoles.includes(Role.ADMIN)) throw new ForbiddenException('You cannot access this document');
    return this.storage.getShortLivedPrivateUrl(document.privateKey, document.fileFormat, document.mimeType);
  }

  async getServiceAreas(userId: string) {
    const provider = await this.requireProvider(userId);
    return this.prisma.providerServiceArea.findMany({ where: { providerId: provider.id }, orderBy: { city: 'asc' } });
  }

  async replaceServiceAreas(userId: string, areas: ServiceAreaDto[]) {
    const provider = await this.requireProvider(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.providerServiceArea.deleteMany({ where: { providerId: provider.id } });
      if (areas.length) await tx.providerServiceArea.createMany({ data: areas.map((area) => ({ providerId: provider.id, city: area.city.trim(), subCity: area.subCity?.trim() })) });
    });
    return this.getServiceAreas(userId);
  }

  async replaceAvailability(userId: string, slots: AvailabilitySlotDto[]) {
    const provider = await this.requireProvider(userId);
    for (const slot of slots) if (slot.endTime <= slot.startTime) throw new BadRequestException('Availability end time must be after start time');
    await this.prisma.$transaction(async (tx) => {
      await tx.availability.deleteMany({ where: { providerId: provider.id } });
      if (slots.length) await tx.availability.createMany({ data: slots.map((slot) => ({ providerId: provider.id, dayOfWeek: slot.dayOfWeek, startTime: slot.startTime, endTime: slot.endTime, isAvailable: slot.isAvailable ?? true })) });
    });
    return this.prisma.availability.findMany({ where: { providerId: provider.id }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] });
  }

  async publicAvailability(providerId: string) {
    const provider = await this.prisma.provider.findFirst({ where: { id: providerId, status: ProviderStatus.APPROVED }, select: { id: true } });
    if (!provider) throw new NotFoundException('Provider not found');
    return this.prisma.availability.findMany({ where: { providerId: provider.id, isAvailable: true }, select: { dayOfWeek: true, startTime: true, endTime: true }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] });
  }

  async requireProvider(userId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { userId }, select: { id: true, status: true, type: true } });
    if (!provider) throw new NotFoundException('Provider profile not found');
    return provider;
  }
}
