import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';
import { UploadService } from '../common/storage/upload.service.js';
import { MeiliService } from '../common/search/meili.service.js';
import { Prisma } from '@prisma/client';

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);

  constructor(
    private prisma: PrismaService,
    private uploadService: UploadService,
    private meili: MeiliService,
  ) {}

  private extractUrlsFromImagesJson(imagesJson: any): string[] {
    if (!imagesJson) return [];
    let items: any[] = [];
    if (typeof imagesJson === 'string') {
      try { items = JSON.parse(imagesJson); } catch (e) { items = []; }
    } else if (Array.isArray(imagesJson)) {
      items = imagesJson;
    }

    const urls: string[] = [];
    for (const item of items) {
      if (typeof item === 'string') {
        urls.push(item);
      } else if (typeof item === 'object' && item !== null) {
        if (item.url) urls.push(item.url);
        if (item.thumbnailUrl) urls.push(item.thumbnailUrl);
      }
    }
    return urls;
  }

  async findAll(query: QueryProductDto, isAdminOrStaff: boolean) {
    const limit = query.limit ? Math.min(Math.max(parseInt(query.limit, 10), 1), 100) : 20;
    const offset = query.offset ? Math.max(parseInt(query.offset, 10), 0) : 0;

    const where: Prisma.ProductWhereInput = {};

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
      include: {
        category: true,
        variants: { where: { isActive: true } },
        optionGroups: true,
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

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

    // Orphan Cleanup: detect removed images and delete storage objects
    if (dto.images !== undefined) {
      const oldUrls = this.extractUrlsFromImagesJson(product.images);
      const newUrls = this.extractUrlsFromImagesJson(dto.images);
      const removedUrls = oldUrls.filter((url) => !newUrls.includes(url));

      for (const removedUrl of removedUrls) {
        await this.uploadService.deleteStorageObject(removedUrl);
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

    await this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
    await this.meili.deleteProduct(id);
    return { success: true, message: 'Product deactivated (soft deleted)' };
  }

  async uploadImage(file: any, productSlug?: string) {
    return this.uploadService.uploadProductImage(file, productSlug);
  }

  async seed100() {
    const { SEED_CATEGORIES, SEED_PRODUCTS } = await import('../../prisma/products.data.js');

    const categoryMap = new Map<string, string>();
    for (const cat of SEED_CATEGORIES) {
      const record = await this.prisma.category.upsert({
        where: { slug: cat.slug },
        update: { name: cat.name },
        create: {
          name: cat.name,
          slug: cat.slug,
        },
      });
      categoryMap.set(cat.slug, record.id);
    }

    let count = 0;
    for (const prod of SEED_PRODUCTS) {
      const categoryId = categoryMap.get(prod.categorySlug);
      const created = await this.prisma.product.upsert({
        where: { slug: prod.slug },
        update: {
          name: prod.name,
          description: prod.description,
          price: new Prisma.Decimal(prod.price),
          stockQuantity: prod.stockQuantity,
          brand: prod.brand,
          categoryId,
          images: JSON.stringify(prod.images),
          isActive: true,
        },
        create: {
          name: prod.name,
          slug: prod.slug,
          description: prod.description,
          price: new Prisma.Decimal(prod.price),
          stockQuantity: prod.stockQuantity,
          brand: prod.brand,
          categoryId,
          images: JSON.stringify(prod.images),
          isActive: true,
        },
      });
      await this.meili.syncProduct(created);
      count++;
    }

    return {
      message: `Successfully seeded ${count} products across ${categoryMap.size} categories!`,
      totalCategories: categoryMap.size,
      totalProducts: count,
    };
  }
}
