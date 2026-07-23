import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  ListObjectsV2CommandOutput,
  DeleteObjectsCommand,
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
   * Verify R2 connectivity by attempting a HeadBucket request.
   */
  async verifyConnectivity(): Promise<boolean> {
    if (!this.isConfigured()) {
      return false;
    }
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return true;
    } catch (error) {
      this.logger.error(`R2 HeadBucket failed for bucket "${this.bucket}": ${error.message}`);
      return false;
    }
  }

  /**
   * Upload a buffer to a specific R2 key with retry-with-backoff (3 attempts).
   */
  async uploadWithKey(
    buffer: Buffer,
    key: string,
    contentType: string = 'image/webp',
    maxRetries: number = 3,
  ): Promise<{ key: string; url: string }> {
    let attempt = 0;
    let lastError: any;

    while (attempt < maxRetries) {
      attempt++;
      try {
        await this.s3.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: buffer,
            ContentType: contentType,
          }),
        );

        const url = this.getPublicUrl(key);
        this.logger.log(`Uploaded file to R2 (attempt ${attempt}): ${key}`);
        return { key, url };
      } catch (error) {
        lastError = error;
        this.logger.warn(
          `R2 upload attempt ${attempt}/${maxRetries} failed for key "${key}": ${error.message}`,
        );
        if (attempt < maxRetries) {
          const backoffMs = Math.pow(2, attempt - 1) * 500; // 500ms, 1000ms, 2000ms
          await new Promise((res) => setTimeout(res, backoffMs));
        }
      }
    }

    throw new Error(
      `Failed to upload to R2 after ${maxRetries} attempts. Last error: ${lastError?.message}`,
    );
  }

  /**
   * Upload a file buffer to R2 with generated key.
   */
  async upload(
    buffer: Buffer,
    folder: string,
    contentType: string = 'image/webp',
  ): Promise<{ key: string; url: string }> {
    const uniqueId = crypto.randomUUID();
    const extension = contentType.split('/')[1] || 'webp';
    const key = `${folder}/${uniqueId}.${extension}`;
    return this.uploadWithKey(buffer, key, contentType);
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
   * Delete multiple files from R2 by their keys.
   */
  async deleteMultiple(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      // S3 batch delete allows max 1000 objects per request
      const chunks = [];
      for (let i = 0; i < keys.length; i += 1000) {
        chunks.push(keys.slice(i, i + 1000));
      }

      for (const chunk of chunks) {
        await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: {
              Objects: chunk.map((key) => ({ Key: key })),
              Quiet: true,
            },
          }),
        );
      }
      this.logger.log(`Deleted ${keys.length} files from R2`);
    } catch (error) {
      this.logger.error(`Failed to bulk delete files from R2`, error);
    }
  }

  /**
   * List all object keys in the R2 bucket.
   */
  async listAllObjects(prefix?: string): Promise<{ key: string; size: number; lastModified?: Date }[]> {
    const objects: { key: string; size: number; lastModified?: Date }[] = [];
    let continuationToken: string | undefined = undefined;

    do {
      const response: ListObjectsV2CommandOutput = await this.s3.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );

      if (response.Contents) {
        for (const item of response.Contents) {
          if (item.Key) {
            objects.push({
              key: item.Key,
              size: item.Size || 0,
              lastModified: item.LastModified,
            });
          }
        }
      }

      continuationToken = response.NextContinuationToken;
    } while (continuationToken);

    return objects;
  }

  /**
   * Get the public URL for a given key.
   */
  getPublicUrl(key: string): string {
    return this.publicUrl ? `${this.publicUrl}/${key}` : `/${key}`;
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
