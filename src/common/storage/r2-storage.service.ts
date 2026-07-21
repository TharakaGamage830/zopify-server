import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import * as crypto from 'crypto';

@Injectable()
export class R2StorageService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly publicUrl: string;
  private readonly logger = new Logger(R2StorageService.name);

  constructor(private config: ConfigService) {
    const accountId = this.config.get<string>('R2_ACCOUNT_ID', '');
    this.bucket = this.config.get<string>('R2_BUCKET_NAME', 'zopify');
    this.publicUrl = this.config.get<string>('R2_PUBLIC_URL', '');

    this.s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: this.config.get<string>('R2_ACCESS_KEY_ID', ''),
        secretAccessKey: this.config.get<string>('R2_SECRET_ACCESS_KEY', ''),
      },
    });
  }

  /**
   * Upload a file buffer to R2.
   * @param buffer - The file content as a Buffer
   * @param folder - The folder/prefix in the bucket (e.g. 'product', 'avatar')
   * @param contentType - The MIME type of the file
   * @returns The public URL of the uploaded file
   */
  async upload(
    buffer: Buffer,
    folder: string,
    contentType: string = 'image/webp',
  ): Promise<{ key: string; url: string }> {
    const uniqueId = crypto.randomUUID();
    const extension = contentType.split('/')[1] || 'webp';
    const key = `${folder}/${uniqueId}.${extension}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );

    const url = this.publicUrl
      ? `${this.publicUrl}/${key}`
      : `/${key}`;

    this.logger.log(`Uploaded file to R2: ${key}`);
    return { key, url };
  }

  /**
   * Delete a file from R2 by its key.
   */
  async delete(key: string): Promise<void> {
    try {
      await this.s3.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      this.logger.log(`Deleted file from R2: ${key}`);
    } catch (error) {
      this.logger.error(`Failed to delete file from R2: ${key}`, error);
    }
  }

  /**
   * Get the public URL for a given key.
   */
  getPublicUrl(key: string): string {
    return this.publicUrl
      ? `${this.publicUrl}/${key}`
      : `/${key}`;
  }

  /**
   * Check if R2 is configured (has credentials).
   */
  isConfigured(): boolean {
    return !!(
      this.config.get<string>('R2_ACCOUNT_ID') &&
      this.config.get<string>('R2_ACCESS_KEY_ID') &&
      this.config.get<string>('R2_SECRET_ACCESS_KEY')
    );
  }
}
