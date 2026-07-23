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

    // 2. Total Order Count
    const orderCount = await this.prisma.order.count();
    const averageOrderValue = orderCount > 0 ? revenue / orderCount : 0;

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

    // 4. Revenue & Order Trend over past 30 days
    const recentOrders = await this.prisma.order.findMany({
      where: {
        createdAt: { gte: thirtyDaysAgo },
        status: { not: 'cancelled' },
      },
      select: {
        createdAt: true,
        totalAmount: true,
      },
    });

    const trendMap = new Map<string, { revenue: number; orders: number }>();
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      trendMap.set(dateStr, { revenue: 0, orders: 0 });
    }

    for (const order of recentOrders) {
      const dateStr = order.createdAt.toISOString().split('T')[0];
      const current = trendMap.get(dateStr) || { revenue: 0, orders: 0 };
      current.revenue += order.totalAmount.toNumber();
      current.orders += 1;
      trendMap.set(dateStr, current);
    }

    const revenueTrend = Array.from(trendMap.entries())
      .map(([date, val]) => ({ date, revenue: val.revenue, orders: val.orders }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // 5. Product-wise Sales Analytics
    const allProducts = await this.prisma.product.findMany({
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    const orderItems = await this.prisma.orderItem.findMany({
      where: {
        order: {
          status: { not: 'cancelled' },
        },
      },
      select: {
        productId: true,
        quantity: true,
        unitPrice: true,
        orderId: true,
      },
    });

    const productSalesMap = new Map<string, { totalSold: number; totalRevenue: number; orderIds: Set<string> }>();
    for (const item of orderItems) {
      const current = productSalesMap.get(item.productId) || { totalSold: 0, totalRevenue: 0, orderIds: new Set() };
      current.totalSold += item.quantity;
      current.totalRevenue += item.quantity * item.unitPrice.toNumber();
      current.orderIds.add(item.orderId);
      productSalesMap.set(item.productId, current);
    }

    const salesByProduct = allProducts.map((p) => {
      const sales = productSalesMap.get(p.id) || { totalSold: 0, totalRevenue: 0, orderIds: new Set() };
      return {
        productId: p.id,
        name: p.name,
        slug: p.slug,
        categoryName: p.category?.name || 'Uncategorized',
        price: p.price.toNumber(),
        stockQuantity: p.stockQuantity,
        totalSold: sales.totalSold,
        totalRevenue: sales.totalRevenue,
        orderCount: sales.orderIds.size,
      };
    }).sort((a, b) => b.totalRevenue - a.totalRevenue);

    // Legacy Top Products (take 5)
    const topProducts = salesByProduct.slice(0, 5).map((p) => ({
      productId: p.productId,
      name: p.name,
      slug: p.slug,
      price: p.price,
      totalSold: p.totalSold,
    }));

    // 6. Category-wise Sales Analytics
    const categorySalesMap = new Map<string, { categoryId: string; name: string; totalRevenue: number; totalSold: number; productCount: number }>();
    for (const prod of salesByProduct) {
      const catKey = prod.categoryName;
      const current = categorySalesMap.get(catKey) || {
        categoryId: prod.categoryName,
        name: catKey,
        totalRevenue: 0,
        totalSold: 0,
        productCount: 0,
      };
      current.totalRevenue += prod.totalRevenue;
      current.totalSold += prod.totalSold;
      current.productCount += 1;
      categorySalesMap.set(catKey, current);
    }

    const totalCategoryRevenue = revenue || 1;
    const salesByCategory = Array.from(categorySalesMap.values()).map((cat) => ({
      ...cat,
      percentage: Number(((cat.totalRevenue / totalCategoryRevenue) * 100).toFixed(1)),
    })).sort((a, b) => b.totalRevenue - a.totalRevenue);

    // 7. Customer-wise Sales Analytics
    const customerOrders = await this.prisma.order.findMany({
      where: {
        status: { not: 'cancelled' },
      },
      include: {
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    const customerSalesMap = new Map<string, {
      userId: string;
      fullName: string;
      email: string;
      totalOrders: number;
      totalSpent: number;
      lastOrderDate: string;
    }>();

    for (const order of customerOrders) {
      if (!order.user) continue;
      const uid = order.user.id;
      const current = customerSalesMap.get(uid) || {
        userId: uid,
        fullName: order.user.fullName || 'Anonymous Customer',
        email: order.user.email || 'N/A',
        totalOrders: 0,
        totalSpent: 0,
        lastOrderDate: order.createdAt.toISOString(),
      };

      current.totalOrders += 1;
      current.totalSpent += order.totalAmount.toNumber();
      if (new Date(order.createdAt) > new Date(current.lastOrderDate)) {
        current.lastOrderDate = order.createdAt.toISOString();
      }
      customerSalesMap.set(uid, current);
    }

    const salesByCustomer = Array.from(customerSalesMap.values()).map((c) => ({
      ...c,
      avgOrderValue: c.totalOrders > 0 ? c.totalSpent / c.totalOrders : 0,
    })).sort((a, b) => b.totalSpent - a.totalSpent);

    // 8. Order Status Distribution
    const statusGroups = await this.prisma.order.groupBy({
      by: ['status'],
      _count: { id: true },
      _sum: { totalAmount: true },
    });

    const orderStatusDistribution = statusGroups.map((g) => ({
      status: g.status,
      count: g._count.id,
      totalAmount: g._sum.totalAmount ? g._sum.totalAmount.toNumber() : 0,
    }));

    // 9. Low Stock Alerts (Active products with stock <= 5)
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
      averageOrderValue,
      userGrowth,
      revenueTrend,
      topProducts,
      salesByProduct,
      salesByCategory,
      salesByCustomer,
      orderStatusDistribution,
      lowStockAlerts: lowStockAlerts.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        stockQuantity: p.stockQuantity,
      })),
    };
  }
}

