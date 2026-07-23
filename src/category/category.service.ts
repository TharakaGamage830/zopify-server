import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { UploadService } from '../common/storage/upload.service.js';

@Injectable()
export class CategoryService {
  constructor(
    private prisma: PrismaService,
    private uploadService: UploadService,
  ) {}

  async getCategories() {
    return this.prisma.category.findMany();
  }

  async getCategoriesTree() {
    const categories = await this.prisma.category.findMany();
    const map = new Map<string, any>();
    const roots: any[] = [];

    for (const cat of categories) {
      map.set(cat.id, { ...cat, children: [] });
    }

    for (const cat of categories) {
      const node = map.get(cat.id);
      if (cat.parentId && map.has(cat.parentId)) {
        map.get(cat.parentId).children.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  async create(dto: CreateCategoryDto) {
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) {
        throw new NotFoundException('Parent category not found');
      }
    }

    const existingSlug = await this.prisma.category.findUnique({
      where: { slug: dto.slug },
    });
    if (existingSlug) {
      throw new BadRequestException('Category slug must be unique');
    }

    return this.prisma.category.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        parentId: dto.parentId || null,
        imageUrl: dto.imageUrl || null,
      },
    });
  }

  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException('Category cannot be its own parent');
      }
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) {
        throw new NotFoundException('Parent category not found');
      }
    }

    if (dto.slug && dto.slug !== category.slug) {
      const existingSlug = await this.prisma.category.findUnique({
        where: { slug: dto.slug },
      });
      if (existingSlug) {
        throw new BadRequestException('Category slug must be unique');
      }
    }

    // Clean up old category image if replaced
    if (dto.imageUrl !== undefined && category.imageUrl && category.imageUrl !== dto.imageUrl) {
      await this.uploadService.deleteStorageObject(category.imageUrl);
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        slug: dto.slug,
        parentId: dto.parentId === undefined ? undefined : (dto.parentId || null),
        imageUrl: dto.imageUrl === undefined ? undefined : (dto.imageUrl || null),
      },
    });
  }

  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    if (category.imageUrl) {
      await this.uploadService.deleteStorageObject(category.imageUrl);
    }

    // Set children's parentId to null first
    await this.prisma.category.updateMany({
      where: { parentId: id },
      data: { parentId: null },
    });

    // Set products' categoryId to null
    await this.prisma.product.updateMany({
      where: { categoryId: id },
      data: { categoryId: null },
    });

    await this.prisma.category.delete({
      where: { id },
    });

    return { success: true };
  }

  async uploadImage(id: string, file: any) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const uploadRes = await this.uploadService.uploadCategoryImage(file, category.slug);

    if (category.imageUrl) {
      await this.uploadService.deleteStorageObject(category.imageUrl);
    }

    const updated = await this.prisma.category.update({
      where: { id },
      data: { imageUrl: uploadRes.url },
    });

    return {
      category: updated,
      upload: uploadRes,
    };
  }
}
