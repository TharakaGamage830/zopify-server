import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { Readable } from 'stream';

@Injectable()
export class CloudinaryStorageService {
  private readonly logger = new Logger(CloudinaryStorageService.name);

  constructor(private readonly config: ConfigService) {
    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME', '');
    const apiKey = this.config.get<string>('CLOUDINARY_API_KEY', '');
    const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET', '');

    if (cloudName && apiKey && apiSecret) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
    }
  }

  /**
   * Check if Cloudinary is configured with credentials.
   */
  isConfigured(): boolean {
    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME', '');
    const apiKey = this.config.get<string>('CLOUDINARY_API_KEY', '');
    const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET', '');
    return !!(cloudName && apiKey && apiSecret);
  }

  /**
   * Verify Cloudinary connectivity.
   */
  async verifyConnectivity(): Promise<boolean> {
    if (!this.isConfigured()) {
      return false;
    }
    try {
      await cloudinary.api.ping();
      return true;
    } catch (error) {
      this.logger.error(`Cloudinary connectivity ping failed: ${error.message}`);
      return false;
    }
  }

  /**
   * Upload a file buffer to Cloudinary with specified key.
   */
  async uploadWithKey(
    buffer: Buffer,
    key: string,
  ): Promise<{ key: string; url: string }> {
    if (!this.isConfigured()) {
      throw new Error('Cloudinary is not configured');
    }

    // Strip extension from key for Cloudinary public_id (e.g. products/slug/uuid.webp -> products/slug/uuid)
    const publicId = key.replace(/\.[^/.]+$/, '');

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          public_id: publicId,
          overwrite: true,
          resource_type: 'image',
        },
        (error, result?: UploadApiResponse) => {
          if (error || !result) {
            const msg = error ? error.message : 'No result returned from Cloudinary';
            this.logger.error(`Cloudinary upload failed for key "${key}": ${msg}`);
            return reject(new Error(msg));
          }
          this.logger.log(`Uploaded file to Cloudinary: ${result.public_id}`);
          resolve({
            key,
            url: result.secure_url,
          });
        },
      );

      const stream = new Readable();
      stream.push(buffer);
      stream.push(null);
      stream.pipe(uploadStream);
    });
  }

  /**
   * Delete a file from Cloudinary by its key.
   */
  async delete(key: string): Promise<void> {
    if (!this.isConfigured()) return;
    try {
      const publicId = key.replace(/\.[^/.]+$/, '');
      await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      this.logger.log(`Deleted file from Cloudinary: ${publicId}`);
    } catch (error) {
      this.logger.error(`Failed to delete file from Cloudinary: ${key}`, error);
    }
  }

  /**
   * Delete multiple files from Cloudinary by key array.
   */
  async deleteMultiple(keys: string[]): Promise<void> {
    if (!this.isConfigured() || keys.length === 0) return;
    try {
      const publicIds = keys.map((k) => k.replace(/\.[^/.]+$/, ''));
      await cloudinary.api.delete_resources(publicIds, { resource_type: 'image' });
      this.logger.log(`Deleted ${publicIds.length} files from Cloudinary`);
    } catch (error) {
      this.logger.error(`Failed to bulk delete files from Cloudinary`, error);
    }
  }
}
