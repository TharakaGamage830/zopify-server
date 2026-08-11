import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service.js';
import { R2StorageService } from './r2-storage.service.js';
import { CloudinaryStorageService } from './cloudinary-storage.service.js';
import { UploadService } from './upload.service.js';
import * as fs from 'fs';
import * as path from 'path';

export interface OrphanScanReport {
  timestamp: Date;
  storageBackend: 'Cloudflare R2' | 'Cloudinary' | 'Local Disk';
  totalObjectsInStorage: number;
  totalReferencedUrls: number;
  totalOrphanedObjects: number;
  totalOrphanedBytes: number;
  orphanedKeys: { key: string; size: number }[];
}

@Injectable()
export class OrphanCleanupService {
  private readonly logger = new Logger(OrphanCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
    private readonly cloudinaryStorage: CloudinaryStorageService,
    private readonly uploadService: UploadService,
  ) {}

  /**
   * Weekly scheduled job to log orphaned objects report.
   */
  @Cron('0 2 * * 0') // Sunday at 2:00 AM
  async handleScheduledOrphanScan() {
    this.logger.log('Starting scheduled weekly orphan storage scan...');
    try {
      const report = await this.scanOrphans();
      this.logger.log(
        `Orphan Scan Complete: Found ${report.totalOrphanedObjects} orphaned objects (${(report.totalOrphanedBytes / (1024 * 1024)).toFixed(2)} MB)`,
      );
    } catch (error) {
      this.logger.error(`Scheduled orphan scan failed: ${error.message}`, error);
    }
  }

  /**
   * Scan storage backend for files that are no longer referenced anywhere in PostgreSQL database.
   */
  async scanOrphans(): Promise<OrphanScanReport> {
    const engine = this.uploadService.getActiveStorageEngine();
    let storageBackend: 'Cloudflare R2' | 'Cloudinary' | 'Local Disk' = 'Local Disk';
    if (engine === 'r2') storageBackend = 'Cloudflare R2';
    else if (engine === 'cloudinary') storageBackend = 'Cloudinary';

    // 1. Gather all referenced URLs from Database
    const referencedKeys = new Set<string>();

    // Products
    const products = await this.prisma.product.findMany({ select: { images: true } });
    for (const p of products) {
      if (!p.images) continue;
      let imgList: any[] = [];
      if (typeof p.images === 'string') {
        try { imgList = JSON.parse(p.images); } catch (e) {}
      } else if (Array.isArray(p.images)) {
        imgList = p.images;
      }

      for (const item of imgList) {
        if (typeof item === 'string') {
          const key = this.uploadService.extractKeyFromUrl(item);
          if (key) referencedKeys.add(key);
        } else if (typeof item === 'object' && item !== null) {
          if (item.url) {
            const key = this.uploadService.extractKeyFromUrl(item.url);
            if (key) referencedKeys.add(key);
          }
          if (item.thumbnailUrl) {
            const thumbKey = this.uploadService.extractKeyFromUrl(item.thumbnailUrl);
            if (thumbKey) referencedKeys.add(thumbKey);
          }
        }
      }
    }

    // Users
    const users = await this.prisma.user.findMany({
      where: { avatarUrl: { not: null } },
      select: { avatarUrl: true },
    });
    for (const u of users) {
      if (u.avatarUrl) {
        const key = this.uploadService.extractKeyFromUrl(u.avatarUrl);
        if (key) referencedKeys.add(key);
      }
    }

    // Categories
    const categories = await this.prisma.category.findMany({
      where: { imageUrl: { not: null } },
      select: { imageUrl: true },
    });
    for (const c of categories) {
      if (c.imageUrl) {
        const key = this.uploadService.extractKeyFromUrl(c.imageUrl);
        if (key) referencedKeys.add(key);
      }
    }

    // ImageHashes
    const hashes = await this.prisma.imageHash.findMany({
      select: { storageKey: true, url: true, thumbnailUrl: true },
    });
    for (const h of hashes) {
      if (h.storageKey) referencedKeys.add(h.storageKey);
      if (h.url) {
        const k = this.uploadService.extractKeyFromUrl(h.url);
        if (k) referencedKeys.add(k);
      }
      if (h.thumbnailUrl) {
        const tk = this.uploadService.extractKeyFromUrl(h.thumbnailUrl);
        if (tk) referencedKeys.add(tk);
      }
    }

    // 2. Fetch objects from actual storage
    const storageObjects: { key: string; size: number }[] = [];

    if (engine === 'r2') {
      const r2Objects = await this.r2Storage.listAllObjects();
      for (const obj of r2Objects) {
        storageObjects.push({ key: obj.key, size: obj.size });
      }
    } else if (engine === 'cloudinary') {
      // Cloudinary objects are managed directly; DB reference audit handles cleanup
    } else {
      const uploadsDir = this.uploadService.getUploadsDir();
      const scanDir = (dir: string, base: string = '') => {
        if (!fs.existsSync(dir)) return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const res = path.join(dir, entry.name);
          const relKey = base ? `${base}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            scanDir(res, relKey);
          } else {
            const stats = fs.statSync(res);
            storageObjects.push({ key: relKey.replace(/\\/g, '/'), size: stats.size });
          }
        }
      };
      scanDir(uploadsDir);
    }

    // 3. Compare storage objects against referenced keys
    const orphanedKeys: { key: string; size: number }[] = [];
    let totalOrphanedBytes = 0;

    for (const obj of storageObjects) {
      if (!referencedKeys.has(obj.key)) {
        orphanedKeys.push(obj);
        totalOrphanedBytes += obj.size;
      }
    }

    return {
      timestamp: new Date(),
      storageBackend,
      totalObjectsInStorage: storageObjects.length,
      totalReferencedUrls: referencedKeys.size,
      totalOrphanedObjects: orphanedKeys.length,
      totalOrphanedBytes,
      orphanedKeys,
    };
  }

  /**
   * Delete specified orphaned keys or run a scan and delete all orphans.
   */
  async deleteOrphans(specificKeys?: string[]): Promise<{ deletedCount: number; freedBytes: number }> {
    const engine = this.uploadService.getActiveStorageEngine();
    let keysToDelete: { key: string; size: number }[] = [];

    if (specificKeys && specificKeys.length > 0) {
      keysToDelete = specificKeys.map((key) => ({ key, size: 0 }));
    } else {
      const scan = await this.scanOrphans();
      keysToDelete = scan.orphanedKeys;
    }

    if (keysToDelete.length === 0) {
      return { deletedCount: 0, freedBytes: 0 };
    }

    const rawKeys = keysToDelete.map((k) => k.key);
    let freedBytes = 0;
    for (const item of keysToDelete) {
      freedBytes += item.size;
    }

    if (engine === 'r2') {
      await this.r2Storage.deleteMultiple(rawKeys);
    } else if (engine === 'cloudinary') {
      await this.cloudinaryStorage.deleteMultiple(rawKeys);
    } else {
      const uploadsDir = this.uploadService.getUploadsDir();
      for (const key of rawKeys) {
        try {
          const fullPath = path.join(uploadsDir, key);
          if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
          }
        } catch (e) {
          this.logger.error(`Failed to delete local orphan file "${key}": ${e.message}`);
        }
      }
    }

    this.logger.log(`Successfully deleted ${rawKeys.length} orphaned files from storage.`);
    return { deletedCount: rawKeys.length, freedBytes };
  }
}
