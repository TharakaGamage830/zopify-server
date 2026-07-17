import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async getSummary() {
    // 1. Total Revenue (sum of all non-cancelled orders)
    const revenueAggregate = await this.prisma.order.aggregate({
      where: {
        status: { not: 'cancelled' },
      },
      _sum: {
        totalAmount: true,
      },
    });
    const revenue = revenueAggregate._sum.totalAmount ? revenueAggregate._sum.totalAmount.toNumber() : 0;

    // 2. Order Count
    const orderCount = await this.prisma.order.count();

    // 3. User Growth (New user signups in last 30 days grouped by day)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentUsers = await this.prisma.user.findMany({
      where: {
        createdAt: { gte: thirtyDaysAgo },
      },
      select: {
        createdAt: true,
      },
    });

    const userGrowthMap = new Map<string, number>();
    for (const user of recentUsers) {
      const day = user.createdAt.toISOString().split('T')[0];
      userGrowthMap.set(day, (userGrowthMap.get(day) || 0) + 1);
    }

    const userGrowth = Array.from(userGrowthMap.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // 4. Top Selling Products (Units sold)
    const topSales = await this.prisma.orderItem.groupBy({
      by: ['productId'],
      _sum: {
        quantity: true,
      },
      orderBy: {
        _sum: {
          quantity: 'desc',
        },
      },
      take: 5,
    });

    const topProducts = await Promise.all(
      topSales.map(async (sale) => {
        const prod = await this.prisma.product.findUnique({
          where: { id: sale.productId },
          select: { name: true, slug: true, price: true },
        });

        return {
          productId: sale.productId,
          name: prod?.name || 'Unknown Product',
          slug: prod?.slug || '',
          price: prod?.price ? prod.price.toNumber() : 0,
          totalSold: sale._sum.quantity || 0,
        };
      })
    );

    // 5. Low Stock Alerts (Active products with stock <= 5)
    const lowStockAlerts = await this.prisma.product.findMany({
      where: {
        stockQuantity: { lte: 5 },
        isActive: true,
      },
      orderBy: {
        stockQuantity: 'asc',
      },
      take: 10,
    });

    return {
      revenue,
      orderCount,
      userGrowth,
      topProducts,
      lowStockAlerts: lowStockAlerts.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        stockQuantity: p.stockQuantity,
      })),
    };
  }
}
