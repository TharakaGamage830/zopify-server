import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  async findAllStock(lowStockOnly = false, threshold = 5) {
    return this.prisma.product.findMany({
      where: lowStockOnly
        ? { stockQuantity: { lte: threshold }, isActive: true }
        : {},
      select: {
        id: true,
        name: true,
        slug: true,
        stockQuantity: true,
        price: true,
        isActive: true,
        category: {
          select: { id: true, name: true },
        },
        variants: {
          select: {
            id: true,
            sku: true,
            name: true,
            stock: true,
          },
        },
      },
      orderBy: { stockQuantity: 'asc' },
    });
  }

  async updateStock(productId: string, quantity: number, mode: 'set' | 'increment' | 'decrement' = 'set') {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    let newStock = quantity;
    if (mode === 'increment') {
      newStock = product.stockQuantity + quantity;
    } else if (mode === 'decrement') {
      newStock = product.stockQuantity - quantity;
    }

    if (newStock < 0) {
      throw new BadRequestException('Stock quantity cannot be negative');
    }

    return this.prisma.product.update({
      where: { id: productId },
      data: { stockQuantity: newStock },
    });
  }

  async updateVariantStock(variantId: string, quantity: number, mode: 'set' | 'increment' | 'decrement' = 'set') {
    const variant = await this.prisma.productVariant.findUnique({ where: { id: variantId } });
    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    let newStock = quantity;
    if (mode === 'increment') {
      newStock = variant.stock + quantity;
    } else if (mode === 'decrement') {
      newStock = variant.stock - quantity;
    }

    if (newStock < 0) {
      throw new BadRequestException('Variant stock quantity cannot be negative');
    }

    return this.prisma.productVariant.update({
      where: { id: variantId },
      data: { stock: newStock },
    });
  }
}
