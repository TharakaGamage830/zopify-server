import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../common/email/email.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { UpdatePaymentStatusDto } from './dto/update-payment-status.dto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';

@Injectable()
export class OrderService {
  constructor(
    private prisma: PrismaService,
    private eventEmitter: EventEmitter2,
    private emailService: EmailService,
  ) {}

  async checkout(userId: string, dto: CreateOrderDto) {
    const productIds = dto.items.map((i) => i.productId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true },
    });

    const resultOrder = await this.prisma.$transaction(async (tx) => {
      // 1. Fetch products to check stock and prices
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
      });

      if (products.length !== productIds.length) {
        throw new NotFoundException('One or more products in your cart do not exist');
      }

      // Check stock
      let totalAmount = new Prisma.Decimal(0);
      const itemsToCreate: { productId: string; quantity: number; unitPrice: Prisma.Decimal }[] = [];

      for (const cartItem of dto.items) {
        const product = products.find((p) => p.id === cartItem.productId);
        if (!product || !product.isActive) {
          throw new BadRequestException(`Product ${cartItem.productId} is not available`);
        }

        if (product.stockQuantity < cartItem.quantity) {
          throw new BadRequestException(
            `Insufficient stock for product "${product.name}". Available: ${product.stockQuantity}, Requested: ${cartItem.quantity}`
          );
        }

        const itemTotal = product.price.mul(cartItem.quantity);
        totalAmount = totalAmount.add(itemTotal);

        itemsToCreate.push({
          productId: product.id,
          quantity: cartItem.quantity,
          unitPrice: product.price,
        });

        // 2. Subtract stock quantity
        await tx.product.update({
          where: { id: product.id },
          data: {
            stockQuantity: {
              decrement: cartItem.quantity,
            },
          },
        });
      }

      // 3. Create the order
      const order = await tx.order.create({
        data: {
          userId,
          status: 'pending',
          totalAmount,
          shippingAddress: dto.shippingAddress as any,
          paymentStatus: 'paid', // Mark payment success on checkout
          items: {
            create: itemsToCreate.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
            })),
          },
        },
        include: {
          items: {
            include: {
              product: true,
            },
          },
        },
      });

      // 4. Emit domain event
      this.eventEmitter.emit('order.completed', {
        orderId: order.id,
        userId,
        totalAmount: order.totalAmount.toNumber(),
        shippingAddress: order.shippingAddress,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
        items: order.items.map((item) => ({
          productId: item.productId,
          productName: item.product.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toNumber(),
        })),
      });

      return order;
    });

    // 5. Send Payment Success Receipt Email to Customer
    if (user && user.email) {
      await this.emailService.sendPaymentReceiptEmail(user.email, user.fullName, resultOrder);
    }

    return resultOrder;
  }


  async getOrders(userId: string, role: string) {
    if (role === 'admin' || role === 'staff') {
      return this.prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, email: true, fullName: true },
          },
        },
      });
    }

    return this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrderDetails(orderId: string, userId: string, role: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: true,
          },
        },
        user: {
          select: { id: true, email: true, fullName: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.userId !== userId && role !== 'admin' && role !== 'staff') {
      throw new ForbiddenException('Not authorized to access this order');
    }

    return order;
  }

  async updateStatus(orderId: string, dto: UpdateOrderStatusDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return this.prisma.order.update({
      where: { id: orderId },
      data: { status: dto.status },
    });
  }

  async updatePaymentStatus(orderId: string, dto: UpdatePaymentStatusDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return this.prisma.order.update({
      where: { id: orderId },
      data: { paymentStatus: dto.paymentStatus },
    });
  }
}
