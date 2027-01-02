import { BadRequestException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';
import type { UploadApiResponse } from 'cloudinary';
import { CLOUDINARY_CLIENT } from './storage.constants';

export type SupportedMimeType = 'image/jpeg' | 'image/png' | 'application/pdf';
export type StoredAsset = { fileId: string; mimeType: SupportedMimeType; format: string; sizeBytes: number };

type CloudinaryClient = {
  uploader: {
    upload_stream: (options: Record<string, unknown>, callback: (error: Error | undefined, result?: UploadApiResponse) => void) => NodeJS.WritableStream;
  };
  utils: {
    private_download_url: (publicId: string, format: string, options: Record<string, unknown>) => string;
  };
};

@Injectable()
export class StorageService {
  constructor(
    private readonly config: ConfigService,
    @Inject(CLOUDINARY_CLIENT) private readonly cloudinary: CloudinaryClient,
  ) {}

  detectMimeType(buffer: Buffer): SupportedMimeType {
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
    throw new BadRequestException('Only JPEG, PNG, and PDF files are accepted');
  }

  maxUploadBytes(): number {
    return this.config.get<number>('UPLOAD_MAX_MB', 10) * 1024 * 1024;
  }

  async uploadPrivate(buffer: Buffer, folder: string, originalName: string): Promise<StoredAsset> {
    const mimeType = this.detectMimeType(buffer);
    return this.upload(buffer, mimeType, folder, originalName, true);
  }

  async uploadPublicImage(buffer: Buffer, folder: string): Promise<StoredAsset> {
    const mimeType = this.detectMimeType(buffer);
    if (mimeType === 'application/pdf') throw new BadRequestException('Service photos must be JPEG or PNG images');
    return this.upload(buffer, mimeType, folder, 'photo', false);
  }

  private async upload(buffer: Buffer, mimeType: SupportedMimeType, folder: string, originalName: string, isPrivate: boolean): Promise<StoredAsset> {
    if (!this.isConfigured()) throw new ServiceUnavailableException('File storage is not configured');
    const resourceType = mimeType === 'application/pdf' ? 'raw' : 'image';
    const result = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = this.cloudinary.uploader.upload_stream(
        { folder, resource_type: resourceType, type: isPrivate ? 'authenticated' : 'upload', use_filename: false, unique_filename: true, filename_override: originalName },
        (error, uploaded) => {
          if (error) reject(error);
          else if (!uploaded) reject(new Error('Cloudinary returned no upload result'));
          else resolve(uploaded);
        },
      );
      Readable.from([buffer]).pipe(stream);
    });
    return { fileId: result.public_id, mimeType, format: result.format, sizeBytes: result.bytes };
  }

  private isConfigured(): boolean {
    return Boolean(this.config.get<string>('CLOUDINARY_CLOUD_NAME') && this.config.get<string>('CLOUDINARY_API_KEY') && this.config.get<string>('CLOUDINARY_API_SECRET'));
  }

  privateUrl(fileId: string, format: string, mimeType: string): { url: string; expiresAt: string } {
    if (!this.isConfigured()) throw new ServiceUnavailableException('File storage is not configured');
    const expires = new Date(Date.now() + 5 * 60 * 1000);
    const url = this.cloudinary.utils.private_download_url(fileId, format, {
      resource_type: mimeType === 'application/pdf' ? 'raw' : 'image',
      type: 'authenticated',
      expires_at: Math.floor(expires.getTime() / 1000),
      attachment: true,
    });
    return { url, expiresAt: expires.toISOString() };
  }

  getShortLivedPrivateUrl(fileId: string, format: string, mimeType: string) {
    return this.privateUrl(fileId, format, mimeType);
  }

  getPublicImageUrl(fileId: string, format: string): string {
    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME');
    if (!cloudName) throw new ServiceUnavailableException('File storage is not configured');
    const safeId = fileId.split('/').map((part) => encodeURIComponent(part)).join('/');
    return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${safeId}.${encodeURIComponent(format)}`;
  }
}
