import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, ProviderStatus, ProviderType } from '../generated/prisma/client';
import { RolesGuard } from '../common/guards/roles.guard';
import { AddressesService } from './addresses/addresses.service';
import { ProvidersService } from './providers/providers.service';
import { CatalogService } from './services/catalog.service';
import { SearchQueryDto, ServiceSort } from './services/dto/category-query.dto';
import { StorageService } from './storage/storage.service';

describe('Day 2 ownership, moderation, upload, and search', () => {
  const prisma = {
    address: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
    provider: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    providerDocument: { findUnique: jest.fn() },
    service: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
    $transaction: jest.fn((operations: unknown[]) => Promise.all(operations)),
  };
  const storage = { uploadPrivate: jest.fn(), uploadPublicImage: jest.fn(), getPublicImageUrl: jest.fn(), getShortLivedPrivateUrl: jest.fn(), maxUploadBytes: jest.fn(() => 10 * 1024 * 1024) };

  beforeEach(() => jest.clearAllMocks());

  it('does not allow a user to update another user address', async () => {
    const addresses = new AddressesService(prisma as never);
    prisma.address.findFirst.mockResolvedValue(null);
    await expect(addresses.update('user-a', 'address-b', { label: 'Home' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.address.findFirst).toHaveBeenCalledWith({ where: { id: 'address-b', userId: 'user-a' }, select: { id: true } });
  });

  it('does not return a private document URL to a stranger', async () => {
    const providers = new ProvidersService(prisma as never, storage as never);
    prisma.providerDocument.findUnique.mockResolvedValue({ id: 'doc-1', privateKey: 'private/file', fileFormat: 'pdf', mimeType: 'application/pdf', provider: { userId: 'owner-id' } });
    await expect(providers.documentUrl('stranger-id', [Role.CUSTOMER], 'doc-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.getShortLivedPrivateUrl).not.toHaveBeenCalled();
  });

  it('rejects files whose content does not match an allowed signature', () => {
    const config = { get: jest.fn((_key: string, fallback: unknown) => fallback) };
    const cloudinary = { uploader: { upload_stream: jest.fn() }, utils: { private_download_url: jest.fn() } };
    const uploads = new StorageService(config as never, cloudinary as never);
    expect(() => uploads.detectMimeType(Buffer.from('this is not an image or pdf'))).toThrow(BadRequestException);
  });

  it('allows the storage provider to be absent during tests and fails only on upload', async () => {
    const config = { get: jest.fn((_key: string, fallback: unknown) => fallback) };
    const cloudinary = { uploader: { upload_stream: jest.fn() }, utils: { private_download_url: jest.fn() } };
    const uploads = new StorageService(config as never, cloudinary as never);
    await expect(uploads.uploadPrivate(Buffer.from('%PDF-1.7 test'), 'docs', 'id.pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects publishing when a provider is not approved', async () => {
    const catalog = new CatalogService(prisma as never, storage as never);
    prisma.provider.findUnique.mockResolvedValue({ id: 'provider-1', status: ProviderStatus.PENDING, type: ProviderType.INDIVIDUAL });
    await expect(catalog.createProviderService('provider-user', { categoryId: 'category-1', title: 'Clean home', description: 'A detailed cleaning service', pricing: 'FIXED', priceSantim: 100000 }, [])).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.service.findMany).not.toHaveBeenCalled();
  });

  it('applies public service filters and excludes private fields', async () => {
    const catalog = new CatalogService(prisma as never, storage as never);
    prisma.service.findMany.mockResolvedValue([{ id: 'service-1', title: 'Pipe repair', photos: [], category: { id: 'category-1', name: 'Plumbing', slug: 'plumbing' }, provider: { id: 'provider-1', type: ProviderType.INDIVIDUAL, displayName: 'Test Provider', averageRating: 4, reviewCount: 2 } }]);
    prisma.service.count.mockResolvedValue(1);
    const query = { keyword: 'pipe', categoryId: 'category-1', city: 'Addis Ababa', providerType: ProviderType.INDIVIDUAL, minPrice: 50000, maxPrice: 250000, minRating: 3, sort: ServiceSort.PRICE, page: 1, limit: 10 } as SearchQueryDto;
    const result = await catalog.searchServices(query);
    const where = prisma.service.findMany.mock.calls[0][0].where;
    expect(where.provider.status).toBe(ProviderStatus.APPROVED);
    expect(where.category.id).toBe('category-1');
    expect(where.provider.serviceAreas.some.city.equals).toBe('Addis Ababa');
    expect(where.priceSantim).toEqual({ gte: 50000, lte: 250000 });
    expect(result.items[0]).not.toHaveProperty('phone');
    expect(result.items[0].provider).not.toHaveProperty('phone');
  });

  it('only searches approved providers, so suspended providers never appear', async () => {
    const catalog = new CatalogService(prisma as never, storage as never);
    prisma.provider.findMany.mockResolvedValue([]);
    const query = { page: 1, limit: 20, sort: ServiceSort.NEWEST } as SearchQueryDto;
    const result = await catalog.searchProviders(query);
    expect(prisma.provider.findMany.mock.calls[0][0].where.status).toBe(ProviderStatus.APPROVED);
    expect(result.items).toEqual([]);
  });

  it('forbids non-admin active roles from admin-only routes', () => {
    const reflector = { getAllAndOverride: jest.fn(() => [Role.ADMIN]) };
    const guard = new RolesGuard(reflector as unknown as Reflector);
    const context = { getHandler: jest.fn(), getClass: jest.fn(), switchToHttp: () => ({ getRequest: () => ({ user: { activeRole: Role.CUSTOMER } }) }) };
    expect(() => guard.canActivate(context as never)).toThrow(ForbiddenException);
  });
});
