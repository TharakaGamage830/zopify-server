import { Global, Module, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { R2StorageService } from './r2-storage.service.js';
import { CloudinaryStorageService } from './cloudinary-storage.service.js';
import { ImageProcessingService } from './image-processing.service.js';
import { UploadService } from './upload.service.js';
import { OrphanCleanupService } from './orphan-cleanup.service.js';
import { StorageController } from './storage.controller.js';

@Global()
@Module({
  controllers: [StorageController],
  providers: [
    R2StorageService,
    CloudinaryStorageService,
    ImageProcessingService,
    UploadService,
    OrphanCleanupService,
  ],
  exports: [
    R2StorageService,
    CloudinaryStorageService,
    ImageProcessingService,
    UploadService,
    OrphanCleanupService,
  ],
})
export class StorageModule implements OnModuleInit {
  private readonly logger = new Logger(StorageModule.name);

  constructor(
    private readonly r2Storage: R2StorageService,
    private readonly cloudinaryStorage: CloudinaryStorageService,
    private readonly uploadService: UploadService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit() {
    const engine = this.uploadService.getActiveStorageEngine();
    const providerSetting = (this.configService.get<string>('STORAGE_PROVIDER') || 'auto').toUpperCase();

    if (engine === 'r2') {
      this.logger.log(`🟢 Storage System: Cloudflare R2 / S3 is ACTIVE [Mode: ${providerSetting}]`);
    } else if (engine === 'cloudinary') {
      this.logger.log(`🟢 Storage System: Cloudinary is ACTIVE [Mode: ${providerSetting}]`);
    } else {
      this.logger.log(`🟡 Storage System: Local Disk is ACTIVE (uploads/) [Mode: ${providerSetting}]`);
    }
  }
}
