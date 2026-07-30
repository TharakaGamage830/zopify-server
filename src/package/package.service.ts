import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePackageDto } from './dto/create-package.dto';
import { UpdatePackageDto } from './dto/update-package.dto';
import { AddPackageToCartDto } from './dto/add-package-to-cart.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class PackageService {
  constructor(private prisma: PrismaService) {}

  async findAll(includeInactive = false) {
    const where: Prisma.PackageWhereInput = includeInactive ? {} : { isActive: true };
    return this.prisma.package.findMany({
      where,
      include: {
        products: {
          include: {
            product: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const pkg = await this.prisma.package.findUnique({
      where: { id },
      include: {
        products: {
          include: {
            product: true,
          },
        },
      },
    });

    if (!pkg) {
      throw new NotFoundException('Package not found');
    }

    return pkg;
  }

  async create(dto: CreatePackageDto) {
    const existingSlug = await this.prisma.package.findUnique({
      where: { slug: dto.slug },
    });
    if (existingSlug) {
      throw new BadRequestException('Package slug must be unique');
    }

    // Verify all products exist
    const productIds = dto.products.map((p) => p.productId);
    const existingProducts = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
    });

    if (existingProducts.length !== productIds.length) {
      throw new NotFoundException('One or more predefined products in package do not exist');
    }

    return this.prisma.package.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        description: dto.description,
        price: new Prisma.Decimal(dto.price),
        images: dto.images ? JSON.stringify(dto.images) : '[]',
        addonLimitType: dto.addonLimitType || 'count',
        addonLimitValue: new Prisma.Decimal(dto.addonLimitValue || 0),
        isActive: dto.isActive !== undefined ? dto.isActive : true,
        products: {
          create: dto.products.map((p) => ({
            productId: p.productId,
            quantity: p.quantity,
          })),
        },
      },
      include: {
        products: {
          include: {
            product: true,
          },
        },
      },
    });
  }

  async update(id: string, dto: UpdatePackageDto) {
    const pkg = await this.prisma.package.findUnique({ where: { id } });
    if (!pkg) {
      throw new NotFoundException('Package not found');
    }

    if (dto.slug && dto.slug !== pkg.slug) {
      const existingSlug = await this.prisma.package.findUnique({
        where: { slug: dto.slug },
      });
      if (existingSlug) {
        throw new BadRequestException('Package slug must be unique');
      }
    }

    if (dto.products) {
      const productIds = dto.products.map((p) => p.productId);
      const existingProducts = await this.prisma.product.findMany({
        where: { id: { in: productIds } },
      });

      if (existingProducts.length !== productIds.length) {
        throw new NotFoundException('One or more predefined products in package do not exist');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.products) {
        await tx.packageProduct.deleteMany({ where: { packageId: id } });
        await tx.packageProduct.createMany({
          data: dto.products.map((p) => ({
            packageId: id,
            productId: p.productId,
            quantity: p.quantity,
          })),
        });
      }

      return tx.package.update({
        where: { id },
        data: {
          name: dto.name,
          slug: dto.slug,
          description: dto.description,
          price: dto.price !== undefined ? new Prisma.Decimal(dto.price) : undefined,
          images: dto.images ? JSON.stringify(dto.images) : undefined,
          addonLimitType: dto.addonLimitType,
          addonLimitValue: dto.addonLimitValue !== undefined ? new Prisma.Decimal(dto.addonLimitValue) : undefined,
          isActive: dto.isActive,
        },
        include: {
          products: {
            include: {
              product: true,
            },
          },
        },
      });
    });
  }

  async remove(id: string) {
    const pkg = await this.prisma.package.findUnique({ where: { id } });
    if (!pkg) {
      throw new NotFoundException('Package not found');
    }

    await this.prisma.package.delete({ where: { id } });
    return { success: true, message: 'Package deleted successfully' };
  }

  /**
   * Validates customer purchasing/adding a package with extra optional addon products.
   * Enforces rules:
   * 1. Customer CANNOT remove predefined products (predefined products are mandatory).
   * 2. Customer addons are validated against the package addon limit (either 'count' or 'amount').
   */
  async validatePackageWithAddons(dto: AddPackageToCartDto) {
    const pkg = await this.findOne(dto.packageId);
    if (!pkg.isActive) {
      throw new BadRequestException('Selected package is not active');
    }

    if (!dto.addons || dto.addons.length === 0) {
      return {
        package: pkg,
        addons: [],
        addonTotalCost: 0,
        addonTotalCount: 0,
      };
    }

    const addonProductIds = dto.addons.map((a) => a.productId);
    const addonProducts = await this.prisma.product.findMany({
      where: { id: { in: addonProductIds }, isActive: true },
    });

    if (addonProducts.length !== addonProductIds.length) {
      throw new NotFoundException('One or more selected addon products do not exist or are inactive');
    }

    let addonTotalCount = 0;
    let addonTotalCost = 0;

    const validatedAddons = dto.addons.map((addon) => {
      const prod = addonProducts.find((p) => p.id === addon.productId)!;
      if (prod.stockQuantity < addon.quantity) {
        throw new BadRequestException(`Insufficient stock for addon product "${prod.name}"`);
      }
      addonTotalCount += addon.quantity;
      addonTotalCost += Number(prod.price) * addon.quantity;

      return {
        productId: prod.id,
        name: prod.name,
        unitPrice: Number(prod.price),
        quantity: addon.quantity,
      };
    });

    const limitVal = Number(pkg.addonLimitValue);

    if (pkg.addonLimitType === 'count') {
      if (addonTotalCount > limitVal) {
        throw new BadRequestException(
          `Addon count limit exceeded for package "${pkg.name}". Allowed max extra items: ${limitVal}, requested: ${addonTotalCount}`,
        );
      }
    } else if (pkg.addonLimitType === 'amount') {
      if (addonTotalCost > limitVal) {
        throw new BadRequestException(
          `Addon total price limit exceeded for package "${pkg.name}". Allowed max total addon amount: ${limitVal}, requested amount: ${addonTotalCost}`,
        );
      }
    }

    return {
      package: pkg,
      addons: validatedAddons,
      addonTotalCost,
      addonTotalCount,
    };
  }
}
