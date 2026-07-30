import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTaxRuleDto } from './dto/create-tax.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class TaxService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.taxRule.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const rule = await this.prisma.taxRule.findUnique({ where: { id } });
    if (!rule) throw new NotFoundException('Tax rule not found');
    return rule;
  }

  async create(dto: CreateTaxRuleDto) {
    if (dto.isDefault) {
      await this.prisma.taxRule.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    return this.prisma.taxRule.create({
      data: {
        name: dto.name,
        rate: new Prisma.Decimal(dto.rate),
        country: dto.country,
        region: dto.region,
        isDefault: dto.isDefault ?? false,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(id: string, dto: Partial<CreateTaxRuleDto>) {
    const rule = await this.prisma.taxRule.findUnique({ where: { id } });
    if (!rule) throw new NotFoundException('Tax rule not found');

    if (dto.isDefault) {
      await this.prisma.taxRule.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    return this.prisma.taxRule.update({
      where: { id },
      data: {
        name: dto.name,
        rate: dto.rate !== undefined ? new Prisma.Decimal(dto.rate) : undefined,
        country: dto.country,
        region: dto.region,
        isDefault: dto.isDefault,
        isActive: dto.isActive,
      },
    });
  }

  async remove(id: string) {
    const rule = await this.prisma.taxRule.findUnique({ where: { id } });
    if (!rule) throw new NotFoundException('Tax rule not found');

    await this.prisma.taxRule.delete({ where: { id } });
    return { success: true, message: 'Tax rule deleted' };
  }

  async calculateTax(amount: number, country?: string, region?: string): Promise<{ rate: number; taxAmount: number }> {
    let rule = null;

    if (country) {
      rule = await this.prisma.taxRule.findFirst({
        where: { country, region: region || null, isActive: true },
      });
    }

    if (!rule) {
      rule = await this.prisma.taxRule.findFirst({
        where: { isDefault: true, isActive: true },
      });
    }

    if (!rule) {
      return { rate: 0, taxAmount: 0 };
    }

    const rate = Number(rule.rate);
    const taxAmount = Number((amount * rate).toFixed(2));

    return { rate, taxAmount };
  }
}
