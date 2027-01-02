import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { ProviderStatus, UserStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CreateCategoryDto } from '../categories/dto/category.dto';
import { UpdateCategoryDto } from '../categories/dto/update-category.dto';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { SearchQueryDto, ServiceSort } from './dto/category-query.dto';

type PhotoRef = { fileId: string; format: string };

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  listCategories() {
    return this.prisma.category.findMany({ where: { isActive: true, parentId: null }, include: { children: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async getCategory(id: string) {
    const category = await this.prisma.category.findFirst({ where: { id, isActive: true }, include: { children: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } }, parent: { select: { id: true, name: true, slug: true } } } });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async createCategory(input: CreateCategoryDto) {
    if (input.parentId && !(await this.prisma.category.findFirst({ where: { id: input.parentId, isActive: true, parentId: null } }))) throw new NotFoundException('Parent category not found');
    try { return await this.prisma.category.create({ data: { name: input.name, slug: input.slug.toLowerCase().trim(), parentId: input.parentId, sortOrder: input.sortOrder } }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Category slug already exists'); throw error; }
  }

  async updateCategory(id: string, input: UpdateCategoryDto) {
    const category = await this.prisma.category.findUnique({ where: { id }, select: { id: true } });
    if (!category) throw new NotFoundException('Category not found');
    if (input.parentId === id) throw new ConflictException('A category cannot be its own parent');
    if (input.parentId && !(await this.prisma.category.findFirst({ where: { id: input.parentId, isActive: true, parentId: null } }))) throw new NotFoundException('Parent category not found');
    try { return await this.prisma.category.update({ where: { id }, data: { name: input.name, slug: input.slug?.toLowerCase().trim(), parentId: input.parentId, sortOrder: input.sortOrder } }); }
    catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Category slug already exists'); throw error; }
  }

  async deactivateCategory(id: string, adminId: string) {
    const category = await this.prisma.category.findUnique({ where: { id }, select: { id: true, isActive: true } });
    if (!category) throw new NotFoundException('Category not found');
    if (!category.isActive) return { id, isActive: false };
    await this.prisma.$transaction([
      this.prisma.category.update({ where: { id }, data: { isActive: false } }),
      this.prisma.category.updateMany({ where: { parentId: id }, data: { isActive: false } }),
      this.prisma.auditLog.create({ data: { actorId: adminId, action: 'CATEGORY_DEACTIVATED', targetType: 'Category', targetId: id } }),
    ]);
    return { id, isActive: false };
  }

  async listProviderServices(userId: string) {
    const provider = await this.requireApprovedProvider(userId);
    const services = await this.prisma.service.findMany({ where: { providerId: provider.id }, include: { category: { select: { id: true, name: true, slug: true, isActive: true } } }, orderBy: { createdAt: 'desc' } });
    return services.map((service) => this.toPublicService(service));
  }

  async createProviderService(userId: string, input: CreateServiceDto, files: Express.Multer.File[]) {
    const provider = await this.requireApprovedProvider(userId);
    const category = await this.prisma.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
    if (!category) throw new NotFoundException('Active category not found');
    const photos = await this.uploadPhotos(provider.id, files);
    const service = await this.prisma.service.create({ data: { categoryId: input.categoryId, title: input.title, description: input.description, pricing: input.pricing, priceSantim: input.priceSantim, scope: input.scope, providerId: provider.id, photos: photos as Prisma.InputJsonValue, isActive: true }, include: { category: { select: { id: true, name: true, slug: true, isActive: true } } } });
    return this.toPublicService(service);
  }

  async updateProviderService(userId: string, id: string, input: UpdateServiceDto, files: Express.Multer.File[]) {
    const provider = await this.requireApprovedProvider(userId);
    const service = await this.prisma.service.findFirst({ where: { id, providerId: provider.id } });
    if (!service) throw new NotFoundException('Service not found');
    if (input.categoryId && !(await this.prisma.category.findFirst({ where: { id: input.categoryId, isActive: true } }))) throw new NotFoundException('Active category not found');
    const photos = files.length ? await this.uploadPhotos(provider.id, files) : undefined;
    const updated = await this.prisma.service.update({ where: { id }, data: { categoryId: input.categoryId, title: input.title, description: input.description, pricing: input.pricing, priceSantim: input.priceSantim, scope: input.scope, ...(photos ? { photos: photos as Prisma.InputJsonValue } : {}) }, include: { category: { select: { id: true, name: true, slug: true, isActive: true } } } });
    return this.toPublicService(updated);
  }

  async deactivateProviderService(userId: string, id: string) {
    const provider = await this.requireApprovedProvider(userId);
    const result = await this.prisma.service.updateMany({ where: { id, providerId: provider.id }, data: { isActive: false } });
    if (!result.count) throw new NotFoundException('Service not found');
    return { id, isActive: false };
  }

  async deactivateListingAsAdmin(id: string, adminId: string, reason: string) {
    const service = await this.prisma.service.findUnique({ where: { id }, select: { id: true, isActive: true } });
    if (!service) throw new NotFoundException('Service not found');
    await this.prisma.$transaction([
      this.prisma.service.update({ where: { id }, data: { isActive: false, moderationReason: reason, moderatedAt: new Date(), moderatedById: adminId } }),
      this.prisma.auditLog.create({ data: { actorId: adminId, action: 'SERVICE_DEACTIVATED', targetType: 'Service', targetId: id, metadata: { reason } } }),
    ]);
    return { id, isActive: false, reason };
  }

  async getPublicService(id: string) {
    const service = await this.prisma.service.findFirst({ where: { id, isActive: true, category: { isActive: true }, provider: { status: ProviderStatus.APPROVED, user: { status: UserStatus.ACTIVE } } }, include: { category: { select: { id: true, name: true, slug: true } }, provider: { select: { id: true, type: true, displayName: true, averageRating: true, reviewCount: true } } } });
    if (!service) throw new NotFoundException('Service not found');
    return this.toPublicService(service);
  }

  async searchServices(query: SearchQueryDto) {
    if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) throw new ConflictException('minPrice cannot be greater than maxPrice');
    const where = {
      isActive: true,
      category: { isActive: true, ...(query.categoryId ? { id: query.categoryId } : {}) },
      provider: {
        status: ProviderStatus.APPROVED,
        user: { status: UserStatus.ACTIVE },
        ...(query.providerType ? { type: query.providerType } : {}),
        ...(query.city ? { serviceAreas: { some: { city: { equals: query.city, mode: 'insensitive' as const } } } } : {}),
        ...(query.minRating !== undefined ? { averageRating: { gte: query.minRating } } : {}),
      },
      ...(query.keyword ? { OR: [{ title: { contains: query.keyword, mode: 'insensitive' as const } }, { description: { contains: query.keyword, mode: 'insensitive' as const } }] } : {}),
      ...((query.minPrice !== undefined || query.maxPrice !== undefined) ? { priceSantim: { ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}), ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}) } } : {}),
    };
    const orderBy = query.sort === ServiceSort.PRICE ? { priceSantim: 'asc' as const } : query.sort === ServiceSort.RATING ? { provider: { averageRating: 'desc' as const } } : { createdAt: 'desc' as const };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({ where, include: { category: { select: { id: true, name: true, slug: true } }, provider: { select: { id: true, type: true, displayName: true, averageRating: true, reviewCount: true } } }, orderBy, skip: (query.page - 1) * query.limit, take: query.limit }),
      this.prisma.service.count({ where }),
    ]);
    return { items: items.map((service) => this.toPublicService(service)), page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) };
  }

  async searchProviders(query: SearchQueryDto) {
    if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) throw new ConflictException('minPrice cannot be greater than maxPrice');
    const serviceWhere = {
      isActive: true,
      category: { isActive: true, ...(query.categoryId ? { id: query.categoryId } : {}) },
      ...(query.minPrice !== undefined ? { priceSantim: { gte: query.minPrice } } : {}),
      ...(query.maxPrice !== undefined ? { priceSantim: { lte: query.maxPrice } } : {}),
    };
    const requiresService = Boolean(query.categoryId || query.minPrice !== undefined || query.maxPrice !== undefined);
    const where = {
      status: ProviderStatus.APPROVED,
      user: { status: UserStatus.ACTIVE },
      ...(query.providerType ? { type: query.providerType } : {}),
      ...(query.keyword ? { OR: [{ displayName: { contains: query.keyword, mode: 'insensitive' as const } }, { description: { contains: query.keyword, mode: 'insensitive' as const } }] } : {}),
      ...(query.city ? { serviceAreas: { some: { city: { equals: query.city, mode: 'insensitive' as const } } } } : {}),
      ...(query.minRating !== undefined ? { averageRating: { gte: query.minRating } } : {}),
      ...(requiresService ? { services: { some: serviceWhere } } : {}),
    };
    const providers = await this.prisma.provider.findMany({ where, include: { serviceAreas: { select: { city: true, subCity: true } }, services: { where: serviceWhere, select: { id: true, title: true, priceSantim: true, pricing: true, categoryId: true }, orderBy: { priceSantim: 'asc' }, take: 5 } } });
    const total = providers.length;
    const sorted = providers.sort((a, b) => {
      if (query.sort === ServiceSort.RATING) return Number(b.averageRating) - Number(a.averageRating);
      if (query.sort === ServiceSort.PRICE) return (a.services[0]?.priceSantim ?? Number.MAX_SAFE_INTEGER) - (b.services[0]?.priceSantim ?? Number.MAX_SAFE_INTEGER);
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
    const items = sorted.slice((query.page - 1) * query.limit, query.page * query.limit).map(({ id, type, displayName, description, averageRating, reviewCount, serviceAreas, services, createdAt }) => ({ id, type, displayName, description, averageRating, reviewCount, serviceAreas, services, createdAt }));
    return { items, page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) };
  }

  async publicProvider(id: string) {
    const provider = await this.prisma.provider.findFirst({ where: { id, status: ProviderStatus.APPROVED, user: { status: UserStatus.ACTIVE } }, select: { id: true, type: true, displayName: true, description: true, averageRating: true, reviewCount: true, createdAt: true, serviceAreas: { select: { city: true, subCity: true } } } });
    if (!provider) throw new NotFoundException('Provider not found');
    return provider;
  }

  async publicServicesForProvider(providerId: string) {
    const provider = await this.prisma.provider.findFirst({ where: { id: providerId, status: ProviderStatus.APPROVED, user: { status: UserStatus.ACTIVE } }, select: { id: true } });
    if (!provider) throw new NotFoundException('Provider not found');
    const services = await this.prisma.service.findMany({ where: { providerId, isActive: true, category: { isActive: true } }, include: { category: { select: { id: true, name: true, slug: true } }, provider: { select: { id: true, type: true, displayName: true, averageRating: true, reviewCount: true } } }, orderBy: { createdAt: 'desc' } });
    return services.map((service) => this.toPublicService(service));
  }

  async requireApprovedProvider(userId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { userId }, select: { id: true, status: true, type: true } });
    if (!provider) throw new NotFoundException('Provider profile not found');
    if (provider.status !== ProviderStatus.APPROVED) throw new ForbiddenException('Only approved providers can publish services');
    return provider;
  }

  private async uploadPhotos(providerId: string, files: Express.Multer.File[]): Promise<PhotoRef[]> {
    if (files.length > 5) throw new ConflictException('A service can have at most five photos');
    for (const file of files) {
      if ((file.size ?? file.buffer.length) > this.storage.maxUploadBytes()) throw new PayloadTooLargeException('Photo exceeds the upload size limit');
      if (this.storage.detectMimeType(file.buffer) === 'application/pdf') throw new BadRequestException('Service photos must be JPEG or PNG images');
    }
    const assets = [];
    for (const file of files) {
      assets.push(await this.storage.uploadPublicImage(file.buffer, `provider-services/${providerId}`));
    }
    return assets.map(({ fileId, format }) => ({ fileId, format }));
  }

  private toPublicService<T extends { photos: Prisma.JsonValue }>(service: T) {
    const refs = Array.isArray(service.photos) ? service.photos as PhotoRef[] : [];
    return { ...service, photos: refs.map(({ fileId, format }) => this.storage.getPublicImageUrl(fileId, format)) };
  }
}
