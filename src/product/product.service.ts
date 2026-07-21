import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';
import { R2StorageService } from '../common/storage/r2-storage.service.js';
import { MeiliService } from '../common/search/meili.service.js';
import { Prisma } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import * as crypto from 'crypto';

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);

  constructor(
    private prisma: PrismaService,
    private r2Storage: R2StorageService,
    private meili: MeiliService,
  ) {}

  async findAll(query: QueryProductDto, isAdminOrStaff: boolean) {
    const limit = query.limit ? Math.min(Math.max(parseInt(query.limit, 10), 1), 100) : 20;
    const offset = query.offset ? Math.max(parseInt(query.offset, 10), 0) : 0;

    const where: Prisma.ProductWhereInput = {};

    // We no longer restrict by isActive = true here so customers can see inactive products as Sold Out

    // Try Meilisearch first if search query is provided
    if (query.search && this.meili.isEnabled) {
      const meiliResult = await this.meili.search(query.search, {
        categoryId: query.categoryId,
        limit,
        offset,
      });

      if (meiliResult) {
        const itemIds = meiliResult.hits.map((h) => h.id);
        const items = await this.prisma.product.findMany({
          where: { id: { in: itemIds } },
          orderBy: { createdAt: 'desc' },
        });
        return {
          items,
          total: meiliResult.totalHits,
          limit,
          offset,
          source: 'meilisearch',
        };
      }
    }

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.minPrice || query.maxPrice) {
      where.price = {};
      if (query.minPrice) {
        where.price.gte = new Prisma.Decimal(query.minPrice);
      }
      if (query.maxPrice) {
        where.price.lte = new Prisma.Decimal(query.maxPrice);
      }
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items,
      total,
      limit,
      offset,
    };
  }

  async findOne(id: string, isAdminOrStaff: boolean) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // We no longer restrict by isActive = true here so customers can view detail of inactive products (which show as Sold Out)

    return product;
  }

  async create(dto: CreateProductDto) {
    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
      });
      if (!category) {
        throw new NotFoundException('Category not found');
      }
    }

    const existingSlug = await this.prisma.product.findUnique({
      where: { slug: dto.slug },
    });
    if (existingSlug) {
      throw new BadRequestException('Product slug must be unique');
    }

    const created = await this.prisma.product.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        description: dto.description,
        price: new Prisma.Decimal(dto.price),
        stockQuantity: dto.stockQuantity || 0,
        images: dto.images ? JSON.stringify(dto.images) : '[]',
        isActive: dto.isActive !== undefined ? dto.isActive : true,
        categoryId: dto.categoryId || null,
      },
    });

    await this.meili.syncProduct(created);
    return created;
  }

  async update(id: string, dto: UpdateProductDto) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
      });
      if (!category) {
        throw new NotFoundException('Category not found');
      }
    }

    if (dto.slug && dto.slug !== product.slug) {
      const existingSlug = await this.prisma.product.findUnique({
        where: { slug: dto.slug },
      });
      if (existingSlug) {
        throw new BadRequestException('Product slug must be unique');
      }
    }

    const data: Prisma.ProductUpdateInput = {
      name: dto.name,
      slug: dto.slug,
      description: dto.description,
      price: dto.price !== undefined ? new Prisma.Decimal(dto.price) : undefined,
      stockQuantity: dto.stockQuantity,
      images: dto.images ? JSON.stringify(dto.images) : undefined,
      isActive: dto.isActive,
      category: dto.categoryId === undefined ? undefined : (dto.categoryId ? { connect: { id: dto.categoryId } } : { disconnect: true }),
    };

    const updated = await this.prisma.product.update({
      where: { id },
      data,
    });

    await this.meili.syncProduct(updated);
    return updated;
  }

  async remove(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Check if product is in any orders
    const orderItemCount = await this.prisma.orderItem.count({
      where: { productId: id },
    });

    if (orderItemCount > 0) {
      // Deactivate instead of delete to keep order records valid
      await this.prisma.product.update({
        where: { id },
        data: { isActive: false },
      });
      return { success: true, message: 'Product has orders, deactivated instead of deleted' };
    }

      await this.prisma.product.delete({
        where: { id },
      });

      await this.meili.deleteProduct(id);
      return { success: true, message: 'Product deleted' };
  }

  async uploadImage(file: any) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    try {
      // Convert buffer to WebP using sharp
      const webpBuffer = await sharp(file.buffer)
        .webp({ quality: 85 })
        .toBuffer();

      // If R2 is configured, upload to cloud storage
      if (this.r2Storage.isConfigured()) {
        this.logger.log('Uploading image to Cloudflare R2...');
        const result = await this.r2Storage.upload(webpBuffer, 'product', 'image/webp');
        return {
          url: result.url,
          originalName: file.originalname,
          mimeType: 'image/webp',
          sizeBytes: webpBuffer.length,
        };
      }

      // Fallback: save locally for development
      this.logger.warn('R2 not configured — falling back to local file storage (dev mode)');
      const filename = `${crypto.randomUUID()}.webp`;
      const uploadsDir = path.resolve(process.cwd(), 'uploads', 'product');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }
      const dest = path.join(uploadsDir, filename);
      fs.writeFileSync(dest, webpBuffer);

      return {
        url: `/uploads/product/${filename}`,
        originalName: file.originalname,
        mimeType: 'image/webp',
        sizeBytes: webpBuffer.length,
      };
    } catch (error) {
      throw new BadRequestException(`Failed to process image: ${error.message}`);
    }
  }
}
