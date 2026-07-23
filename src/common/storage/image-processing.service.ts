import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import sharp from 'sharp';
import fileType from 'file-type';
import * as crypto from 'crypto';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_DIMENSION_PX = 8000; // 8000 x 8000 max resolution
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/tiff',
]);

@Injectable()
export class ImageProcessingService {
  private readonly logger = new Logger(ImageProcessingService.name);

  /**
   * Validate file buffer for size, real magic bytes file signature, and dimensions.
   */
  async validateImageBuffer(buffer: Buffer, originalName?: string): Promise<{ mime: string; ext: string }> {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Empty file buffer provided');
    }

    if (buffer.length > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File size exceeds maximum allowed limit of ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB`,
      );
    }

    // Magic bytes content signature validation using file-type
    const ftResult = await fileType.fromBuffer(buffer);
    let detectedMime: string | undefined = ftResult?.mime;
    let detectedExt: string | undefined = ftResult?.ext;

    // Fallback: If file-type fails, verify via sharp metadata
    if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
      try {
        const metadata = await sharp(buffer).metadata();
        if (metadata.format) {
          detectedMime = `image/${metadata.format}`;
          detectedExt = metadata.format;
        }
      } catch (err) {
        throw new BadRequestException(
          `Invalid file format for "${originalName || 'uploaded file'}". Only valid image files are allowed.`,
        );
      }
    }

    if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
      throw new BadRequestException(
        `Unsupported image type "${detectedMime || 'unknown'}". Allowed formats: JPG, PNG, WEBP, GIF, AVIF, TIFF.`,
      );
    }

    // Inspect metadata for decompression bomb protection (dimension validation)
    try {
      const metadata = await sharp(buffer).metadata();
      const width = metadata.width || 0;
      const height = metadata.height || 0;

      if (width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
        throw new BadRequestException(
          `Image dimensions (${width}x${height}px) exceed maximum limit of ${MAX_DIMENSION_PX}x${MAX_DIMENSION_PX}px`,
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(`Failed to read image metadata: ${error.message}`);
    }

    return { mime: detectedMime, ext: detectedExt || 'webp' };
  }

  /**
   * Process product image: generates full size WebP + 400px thumbnail WebP.
   */
  async processProductImage(buffer: Buffer): Promise<{ full: Buffer; thumbnail: Buffer }> {
    const full = await sharp(buffer)
      .rotate() // auto-orient based on EXIF
      .webp({ quality: 85 })
      .toBuffer();

    const thumbnail = await sharp(buffer)
      .rotate()
      .resize(400, null, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

    return { full, thumbnail };
  }

  /**
   * Process avatar image: 200x200 square cover crop WebP.
   */
  async processAvatar(buffer: Buffer): Promise<Buffer> {
    return sharp(buffer)
      .rotate()
      .resize(200, 200, { fit: 'cover' })
      .webp({ quality: 80 })
      .toBuffer();
  }

  /**
   * Process category image: max 800px width WebP.
   */
  async processCategoryImage(buffer: Buffer): Promise<Buffer> {
    return sharp(buffer)
      .rotate()
      .resize(800, null, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  }

  /**
   * Compute SHA-256 hash of a file buffer for deduplication.
   */
  computeHash(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }
}
