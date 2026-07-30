import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ShippingProvider,
  ShippingEstimateRequest,
  ShippingEstimateResult,
} from '../common/interfaces/shipping-provider.interface.js';
import { Prisma } from '@prisma/client';

export class CreateShippingZoneDto {
  name: string;
  cities: string[];
  baseFee: number;
  freeThreshold?: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  carrier?: string;
  isActive?: boolean;
}

@Injectable()
export class ShippingService implements ShippingProvider {
  private readonly DEFAULT_FREE_SHIPPING_THRESHOLD = 5000;

  constructor(private prisma: PrismaService) {}

  async calculateShipping(request: ShippingEstimateRequest): Promise<ShippingEstimateResult> {
    const cityClean = (request.city || '').trim().toLowerCase();
    const orderTotal = request.orderTotal || 0;

    // Check DB shipping zones
    const zones = await this.prisma.shippingZone.findMany({
      where: { isActive: true },
    });

    let matchedZone = null;
    for (const z of zones) {
      let citiesList: string[] = [];
      if (Array.isArray(z.cities)) {
        citiesList = z.cities as string[];
      } else if (typeof z.cities === 'string') {
        try {
          citiesList = JSON.parse(z.cities);
        } catch (e) {
          citiesList = [];
        }
      }

      if (citiesList.some((c) => cityClean.includes(c.toLowerCase()))) {
        matchedZone = z;
        break;
      }
    }

    if (matchedZone) {
      const threshold = matchedZone.freeThreshold !== null ? Number(matchedZone.freeThreshold) : this.DEFAULT_FREE_SHIPPING_THRESHOLD;
      const isFree = orderTotal >= threshold;
      const baseFee = Number(matchedZone.baseFee);
      const finalFee = isFree ? 0 : baseFee;

      const deliveryDate = new Date();
      deliveryDate.setDate(deliveryDate.getDate() + matchedZone.estimatedDaysMax);

      return {
        zone: matchedZone.name,
        shippingFee: finalFee,
        isFreeShipping: isFree,
        freeShippingThreshold: threshold,
        estimatedDeliveryDate: deliveryDate.toISOString(),
        estimatedDaysMin: matchedZone.estimatedDaysMin,
        estimatedDaysMax: matchedZone.estimatedDaysMax,
        carrier: matchedZone.carrier || 'Zopify Logistics',
      };
    }

    // Fallback defaults if no DB zone matched
    const isFreeShipping = orderTotal >= this.DEFAULT_FREE_SHIPPING_THRESHOLD;
    const baseFee = 450;
    const finalFee = isFreeShipping ? 0 : baseFee;
    const daysMax = 5;

    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() + daysMax);

    return {
      zone: 'Standard Sri Lanka Delivery',
      shippingFee: finalFee,
      isFreeShipping,
      freeShippingThreshold: this.DEFAULT_FREE_SHIPPING_THRESHOLD,
      estimatedDeliveryDate: deliveryDate.toISOString(),
      estimatedDaysMin: 3,
      estimatedDaysMax: daysMax,
      carrier: 'Zopify Express Logistics',
    };
  }

  // Admin CRUD for Shipping Zones
  async findAllZones() {
    return this.prisma.shippingZone.findMany({ orderBy: { name: 'asc' } });
  }

  async createZone(dto: CreateShippingZoneDto) {
    return this.prisma.shippingZone.create({
      data: {
        name: dto.name,
        cities: JSON.stringify(dto.cities || []),
        baseFee: new Prisma.Decimal(dto.baseFee),
        freeThreshold: dto.freeThreshold ? new Prisma.Decimal(dto.freeThreshold) : null,
        estimatedDaysMin: dto.estimatedDaysMin,
        estimatedDaysMax: dto.estimatedDaysMax,
        carrier: dto.carrier,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateZone(id: string, dto: Partial<CreateShippingZoneDto>) {
    const zone = await this.prisma.shippingZone.findUnique({ where: { id } });
    if (!zone) throw new NotFoundException('Shipping zone not found');

    return this.prisma.shippingZone.update({
      where: { id },
      data: {
        name: dto.name,
        cities: dto.cities ? JSON.stringify(dto.cities) : undefined,
        baseFee: dto.baseFee !== undefined ? new Prisma.Decimal(dto.baseFee) : undefined,
        freeThreshold: dto.freeThreshold !== undefined ? (dto.freeThreshold ? new Prisma.Decimal(dto.freeThreshold) : null) : undefined,
        estimatedDaysMin: dto.estimatedDaysMin,
        estimatedDaysMax: dto.estimatedDaysMax,
        carrier: dto.carrier,
        isActive: dto.isActive,
      },
    });
  }

  async deleteZone(id: string) {
    const zone = await this.prisma.shippingZone.findUnique({ where: { id } });
    if (!zone) throw new NotFoundException('Shipping zone not found');

    await this.prisma.shippingZone.delete({ where: { id } });
    return { success: true, message: 'Shipping zone deleted' };
  }
}
