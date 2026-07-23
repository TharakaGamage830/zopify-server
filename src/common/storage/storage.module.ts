import { Global, Module, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { R2StorageService } from './r2-storage.service.js';
import { ImageProcessingService } from './image-processing.service.js';
import { UploadService } from './upload.service.js';
import { OrphanCleanupService } from './orphan-cleanup.service.js';
import { StorageController } from './storage.controller.js';

@Global()
@Module({
  controllers: [StorageController],
  providers: [
    R2StorageService,
    ImageProcessingService,
    UploadService,
    OrphanCleanupService,
  ],
  exports: [
    R2StorageService,
    ImageProcessingService,
    UploadService,
    OrphanCleanupService,
  ],
})
export class StorageModule implements OnModuleInit {
  private readonly logger = new Logger(StorageModule.name);

  constructor(
    private readonly r2Storage: R2StorageService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit() {
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    const isR2Connected = await this.r2Storage.verifyConnectivity();

    if (isR2Connected) {
      this.logger.log('🟢 Storage System Initialized: Cloudflare R2 storage is ACTIVE and verified');
    } else {
      if (isProd) {
        this.logger.error(
          '🔴 CRITICAL ERROR: Cloudflare R2 storage verification failed in PRODUCTION mode! Server startup aborted.',
        );
        throw new Error(
          'Cloudflare R2 storage is required in production environment (NODE_ENV=production). Local fallback is disallowed.',
        );
      } else {
        this.logger.warn(
          '🟡 STORAGE WARNING: Cloudflare R2 is not configured or unreachable. Falling back to local disk storage (server/uploads) for DEVELOPMENT mode.',
        );
      }
    }
  }
}
