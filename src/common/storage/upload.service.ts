import { Injectable, BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';
import { R2StorageService } from './r2-storage.service.js';
import { ImageProcessingService } from './image-processing.service.js';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface ProductUploadResult {
  url: string;
  thumbnailUrl: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SingleUploadResult {
  url: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
    private readonly imageProcessing: ImageProcessingService,
  ) { }

  /**
   * Helper: returns true if Cloudflare R2 is configured and active.
   */
  isR2Active(): boolean {
    return this.r2Storage.isConfigured();
  }

  /**
   * Helper: assert storage availability. In production, requires R2.
   */
  private checkStorageAvailable() {
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    if (isProd && !this.isR2Active()) {
      throw new InternalServerErrorException(
        'Cloudflare R2 storage is not configured or reachable. Fallback to local storage is disabled in production.',
      );
    }
  }

  /**
   * Helper: save file buffer locally in uploads directory.
   */
  private saveLocal(relativeKey: string, buffer: Buffer): string {
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    const fullDest = path.join(uploadsDir, relativeKey);
    const dirName = path.dirname(fullDest);

    if (!fs.existsSync(dirName)) {
      fs.mkdirSync(dirName, { recursive: true });
    }

    fs.writeFileSync(fullDest, buffer);
    const baseUrl = this.config.get<string>('APP_URL') || 'http://localhost:3000';
    // Format: http://localhost:3000/uploads/products/slug/uuid.webp
    return `${baseUrl}/uploads/${relativeKey.replace(/\\/g, '/')}`;
  }

  /**
   * Helper: delete local file by relative key.
   */
  private deleteLocal(relativeKey: string) {
    try {
      const uploadsDir = path.resolve(process.cwd(), 'uploads');
      const fullDest = path.join(uploadsDir, relativeKey);
      if (fs.existsSync(fullDest)) {
        fs.unlinkSync(fullDest);
      }
    } catch (e) {
      this.logger.error(`Failed to delete local file: ${relativeKey}`, e);
    }
  }

  /**
   * Extract storage key from a URL (works for both R2 public URLs and local APP_URL).
   */
  extractKeyFromUrl(url: string): string | null {
    if (!url) return null;
    const r2PublicUrl = this.config.get<string>('R2_PUBLIC_URL', '');
    const appUrl = this.config.get<string>('APP_URL', 'http://localhost:3000');

    if (r2PublicUrl && url.startsWith(r2PublicUrl)) {
      return url.replace(`${r2PublicUrl}/`, '').replace(/^\//, '');
    }

    const localPrefix = `${appUrl}/uploads/`;
    if (url.startsWith(localPrefix)) {
      return url.replace(localPrefix, '');
    }

    // Fallback URL path extraction (e.g. /uploads/products/...)
    if (url.includes('/uploads/')) {
      return url.split('/uploads/')[1];
    }

    return null;
  }

  /**
   * Sanitize slug for folder naming.
   */
  private sanitizeSlug(slug?: string): string {
    if (!slug) return '_staging';
    return slug.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-');
  }

  /**
   * Upload Product Image with Full + Thumbnail variants, validation, deduplication, and atomic rollback.
   */
  async uploadProductImage(file: any, productSlug?: string): Promise<ProductUploadResult> {
    this.checkStorageAvailable();

    if (!file || !file.buffer) {
      throw new BadRequestException('No file uploaded');
    }

    // 1. Validate magic bytes, size, and max dimensions
    await this.imageProcessing.validateImageBuffer(file.buffer, file.originalname);

    // 2. Process image into full WebP and 400px thumbnail WebP
    const { full, thumbnail } = await this.imageProcessing.processProductImage(file.buffer);

    // 3. Compute SHA-256 hash of full image for deduplication
    const hash = this.imageProcessing.computeHash(full);

    // Check for existing deduplicated image hash
    const existingHash = await this.prisma.imageHash.findUnique({
      where: { sha256: hash },
    });

    if (existingHash && existingHash.thumbnailUrl) {
      // Increment refCount
      await this.prisma.imageHash.update({
        where: { id: existingHash.id },
        data: { refCount: { increment: 1 } },
      });

      this.logger.log(`Deduplicated image found for hash ${hash.substring(0, 10)}. Reusing existing URLs.`);
      return {
        url: existingHash.url,
        thumbnailUrl: existingHash.thumbnailUrl,
        originalName: file.originalname || 'image.webp',
        mimeType: 'image/webp',
        sizeBytes: full.length,
      };
    }

    // 4. Generate keys with folder structure: products/{slug}/uuid.webp
    const folderSlug = this.sanitizeSlug(productSlug);
    const uuid = crypto.randomUUID();
    const fullKey = `products/${folderSlug}/${uuid}.webp`;
    const thumbKey = `products/${folderSlug}/${uuid}-thumb.webp`;

    let fullUrl = '';
    let thumbUrl = '';
    const uploadedKeys: string[] = [];
    const writtenLocalKeys: string[] = [];

    try {
      if (this.isR2Active()) {
        const fullResult = await this.r2Storage.uploadWithKey(full, fullKey, 'image/webp');
        uploadedKeys.push(fullKey);
        fullUrl = fullResult.url;

        const thumbResult = await this.r2Storage.uploadWithKey(thumbnail, thumbKey, 'image/webp');
        uploadedKeys.push(thumbKey);
        thumbUrl = thumbResult.url;
      } else {
        fullUrl = this.saveLocal(fullKey, full);
        writtenLocalKeys.push(fullKey);

        thumbUrl = this.saveLocal(thumbKey, thumbnail);
        writtenLocalKeys.push(thumbKey);
      }

      // 5. Store image hash record in DB
      await this.prisma.imageHash.create({
        data: {
          sha256: hash,
          storageKey: fullKey,
          url: fullUrl,
          thumbnailUrl: thumbUrl,
          refCount: 1,
          sizeBytes: full.length,
        },
      });

      return {
        url: fullUrl,
        thumbnailUrl: thumbUrl,
        originalName: file.originalname || 'image.webp',
        mimeType: 'image/webp',
        sizeBytes: full.length,
      };
    } catch (error) {
      // Atomic Rollback on failure
      this.logger.error(`Product image upload failed. Rolling back created storage objects...`, error);
      if (uploadedKeys.length > 0) {
        await this.r2Storage.deleteMultiple(uploadedKeys);
      }
      for (const localKey of writtenLocalKeys) {
        this.deleteLocal(localKey);
      }
      throw new BadRequestException(`Failed to upload product image: ${error.message}`);
    }
  }

  /**
   * Upload Avatar Image with validation, deduplication, and atomic rollback.
   */
  async uploadAvatar(file: any, userId?: string): Promise<SingleUploadResult> {
    this.checkStorageAvailable();

    if (!file || !file.buffer) {
      throw new BadRequestException('No file uploaded');
    }

    await this.imageProcessing.validateImageBuffer(file.buffer, file.originalname);
    const avatarBuffer = await this.imageProcessing.processAvatar(file.buffer);
    const hash = this.imageProcessing.computeHash(avatarBuffer);

    // Dedup check
    const existingHash = await this.prisma.imageHash.findUnique({
      where: { sha256: hash },
    });

    if (existingHash) {
      await this.prisma.imageHash.update({
        where: { id: existingHash.id },
        data: { refCount: { increment: 1 } },
      });
      return {
        url: existingHash.url,
        originalName: file.originalname || 'avatar.webp',
        mimeType: 'image/webp',
        sizeBytes: avatarBuffer.length,
      };
    }

    const folder = userId ? `avatars/${userId}` : 'avatars';
    const uuid = crypto.randomUUID();
    const key = `${folder}/${uuid}.webp`;

    let url = '';
    let isR2 = false;

    try {
      if (this.isR2Active()) {
        isR2 = true;
        const res = await this.r2Storage.uploadWithKey(avatarBuffer, key, 'image/webp');
        url = res.url;
      } else {
        url = this.saveLocal(key, avatarBuffer);
      }

      await this.prisma.imageHash.create({
        data: {
          sha256: hash,
          storageKey: key,
          url,
          refCount: 1,
          sizeBytes: avatarBuffer.length,
        },
      });

      return {
        url,
        originalName: file.originalname || 'avatar.webp',
        mimeType: 'image/webp',
        sizeBytes: avatarBuffer.length,
      };
    } catch (error) {
      if (isR2) await this.r2Storage.delete(key);
      else this.deleteLocal(key);
      throw new BadRequestException(`Failed to upload avatar: ${error.message}`);
    }
  }

  /**
   * Upload Category Image.
   */
  async uploadCategoryImage(file: any, categorySlug?: string): Promise<SingleUploadResult> {
    this.checkStorageAvailable();

    if (!file || !file.buffer) {
      throw new BadRequestException('No file uploaded');
    }

    await this.imageProcessing.validateImageBuffer(file.buffer, file.originalname);
    const categoryBuffer = await this.imageProcessing.processCategoryImage(file.buffer);
    const hash = this.imageProcessing.computeHash(categoryBuffer);

    const existingHash = await this.prisma.imageHash.findUnique({
      where: { sha256: hash },
    });

    if (existingHash) {
      await this.prisma.imageHash.update({
        where: { id: existingHash.id },
        data: { refCount: { increment: 1 } },
      });
      return {
        url: existingHash.url,
        originalName: file.originalname || 'category.webp',
        mimeType: 'image/webp',
        sizeBytes: categoryBuffer.length,
      };
    }

    const folderSlug = this.sanitizeSlug(categorySlug);
    const uuid = crypto.randomUUID();
    const key = `categories/${folderSlug}/${uuid}.webp`;

    let url = '';
    let isR2 = false;

    try {
      if (this.isR2Active()) {
        isR2 = true;
        const res = await this.r2Storage.uploadWithKey(categoryBuffer, key, 'image/webp');
        url = res.url;
      } else {
        url = this.saveLocal(key, categoryBuffer);
      }

      await this.prisma.imageHash.create({
        data: {
          sha256: hash,
          storageKey: key,
          url,
          refCount: 1,
          sizeBytes: categoryBuffer.length,
        },
      });

      return {
        url,
        originalName: file.originalname || 'category.webp',
        mimeType: 'image/webp',
        sizeBytes: categoryBuffer.length,
      };
    } catch (error) {
      if (isR2) await this.r2Storage.delete(key);
      else this.deleteLocal(key);
      throw new BadRequestException(`Failed to upload category image: ${error.message}`);
    }
  }

  /**
   * Safely delete an image object by its URL. Handles refCount decrements for deduplicated images.
   */
  async deleteStorageObject(url: string): Promise<void> {
    if (!url) return;

    // Check if this URL exists in ImageHash table
    const hashRecord = await this.prisma.imageHash.findFirst({
      where: { OR: [{ url }, { thumbnailUrl: url }] },
    });

    if (hashRecord) {
      if (hashRecord.refCount > 1) {
        // Decrement refCount, don't delete actual underlying storage object yet
        await this.prisma.imageHash.update({
          where: { id: hashRecord.id },
          data: { refCount: { decrement: 1 } },
        });
        this.logger.log(`Decremented refCount for shared image URL: ${url}`);
        return;
      }

      // refCount reaches 0, delete hash record and actual storage objects
      await this.prisma.imageHash.delete({ where: { id: hashRecord.id } });

      const keysToDelete: string[] = [];
      const mainKey = this.extractKeyFromUrl(hashRecord.url);
      if (mainKey) keysToDelete.push(mainKey);

      if (hashRecord.thumbnailUrl) {
        const thumbKey = this.extractKeyFromUrl(hashRecord.thumbnailUrl);
        if (thumbKey) keysToDelete.push(thumbKey);
      }

      for (const key of keysToDelete) {
        if (this.isR2Active()) {
          await this.r2Storage.delete(key);
        } else {
          this.deleteLocal(key);
        }
      }
      return;
    }

    // Direct deletion if not tracked in ImageHash
    const key = this.extractKeyFromUrl(url);
    if (key) {
      if (this.isR2Active()) {
        await this.r2Storage.delete(key);
      } else {
        this.deleteLocal(key);
      }
    }
  }
}
