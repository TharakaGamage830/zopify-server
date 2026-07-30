import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVariantDto, CreateOptionGroupDto } from './dto/create-variant.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class VariantService {
  constructor(private prisma: PrismaService) {}

  async findProductVariants(productId: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    return this.prisma.productVariant.findMany({
      where: { productId },
      orderBy: { name: 'asc' },
    });
  }

  async createVariant(productId: string, dto: CreateVariantDto) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    const existingSku = await this.prisma.productVariant.findUnique({ where: { sku: dto.sku } });
    if (existingSku) throw new BadRequestException('Variant SKU must be unique');

    return this.prisma.productVariant.create({
      data: {
        productId,
        sku: dto.sku,
        name: dto.name,
        price: new Prisma.Decimal(dto.price),
        stock: dto.stock ?? 0,
        weight: dto.weight !== undefined ? new Prisma.Decimal(dto.weight) : null,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateVariant(id: string, dto: Partial<CreateVariantDto>) {
    const variant = await this.prisma.productVariant.findUnique({ where: { id } });
    if (!variant) throw new NotFoundException('Variant not found');

    if (dto.sku && dto.sku !== variant.sku) {
      const existingSku = await this.prisma.productVariant.findUnique({ where: { sku: dto.sku } });
      if (existingSku) throw new BadRequestException('Variant SKU must be unique');
    }

    return this.prisma.productVariant.update({
      where: { id },
      data: {
        sku: dto.sku,
        name: dto.name,
        price: dto.price !== undefined ? new Prisma.Decimal(dto.price) : undefined,
        stock: dto.stock,
        weight: dto.weight !== undefined ? new Prisma.Decimal(dto.weight) : undefined,
        isActive: dto.isActive,
      },
    });
  }

  async deleteVariant(id: string) {
    const variant = await this.prisma.productVariant.findUnique({ where: { id } });
    if (!variant) throw new NotFoundException('Variant not found');

    await this.prisma.productVariant.delete({ where: { id } });
    return { success: true, message: 'Variant deleted' };
  }

  async createOptionGroup(productId: string, dto: CreateOptionGroupDto) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    return this.prisma.productOptionGroup.create({
      data: {
        productId,
        name: dto.name,
        values: JSON.stringify(dto.values),
      },
    });
  }

  async getOptionGroups(productId: string) {
    return this.prisma.productOptionGroup.findMany({ where: { productId } });
  }
}
