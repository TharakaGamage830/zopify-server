import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { Prisma } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import * as crypto from 'crypto';

@Injectable()
export class ProductService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: QueryProductDto, isAdminOrStaff: boolean) {
    const limit = query.limit ? Math.min(Math.max(parseInt(query.limit, 10), 1), 100) : 20;
    const offset = query.offset ? Math.max(parseInt(query.offset, 10), 0) : 0;

    const where: Prisma.ProductWhereInput = {};

    // We no longer restrict by isActive = true here so customers can see inactive products as Sold Out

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

    return this.prisma.product.create({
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

    return this.prisma.product.update({
      where: { id },
      data,
    });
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

    return { success: true, message: 'Product deleted' };
  }

  async uploadImage(file: any) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    const uniqueId = crypto.randomUUID();
    const filename = `${uniqueId}.webp`;

    const clientDestDir = 'd:/University/Zopify/client/public/product';
    const adminDestDir = 'd:/University/Zopify/admin/public/product';
    
    // Ensure destination directories exist
    if (!fs.existsSync(clientDestDir)) {
      fs.mkdirSync(clientDestDir, { recursive: true });
    }
    if (!fs.existsSync(adminDestDir)) {
      fs.mkdirSync(adminDestDir, { recursive: true });
    }

    const clientDest = path.join(clientDestDir, filename);
    const adminDest = path.join(adminDestDir, filename);

    try {
      // Convert buffer to WebP using sharp
      const webpBuffer = await sharp(file.buffer)
        .webp({ quality: 85 })
        .toBuffer();

      // Write to both directories
      fs.writeFileSync(clientDest, webpBuffer);
      fs.writeFileSync(adminDest, webpBuffer);

      return {
        url: `/product/${filename}`,
        originalName: file.originalname,
        mimeType: 'image/webp',
        sizeBytes: webpBuffer.length,
      };
    } catch (error) {
      throw new BadRequestException(`Failed to process image: ${error.message}`);
    }
  }
}
