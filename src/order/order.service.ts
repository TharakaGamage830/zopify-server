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
  constructor(private prisma: PrismaService, private eventEmitter: EventEmitter2, private emailService: EmailService) {}

  private generateOrderNumber(): string {
    const now = new Date();
    const timestamp = now.toISOString().slice(2, 19).replace(/[-T:]/g, ''); // YYMMDDHHMMSS
    const randomDigits = Math.floor(1000 + Math.random() * 9000).toString();
    return `${timestamp}${randomDigits}`;
  }

  async checkout(userId: string, dto: CreateOrderDto) {
    const productIds = dto.items.map((i) => i.productId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true },
    });

    const resultOrder = await this.prisma.$transaction(async (tx) => {
      // 1. Fetch products
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
      });

      if (products.length !== productIds.length) {
        throw new NotFoundException('One or more products in your cart do not exist');
      }

      // Check stock and calculate subtotal
      let subtotal = new Prisma.Decimal(0);
      const itemsToCreate: { productId: string; variantId?: string; quantity: number; unitPrice: Prisma.Decimal }[] = [];

      for (const cartItem of dto.items) {
        const product = products.find((p) => p.id === cartItem.productId);
        if (!product || !product.isActive) {
          throw new BadRequestException(`Product ${cartItem.productId} is not available`);
        }

        let unitPrice = product.price;

        if (cartItem.variantId) {
          const variant = await tx.productVariant.findUnique({ where: { id: cartItem.variantId } });
          if (!variant || !variant.isActive) {
            throw new BadRequestException(`Product variant ${cartItem.variantId} is not available`);
          }
          if (variant.stock < cartItem.quantity) {
            throw new BadRequestException(
              `Insufficient stock for variant "${variant.name}". Available: ${variant.stock}, Requested: ${cartItem.quantity}`
            );
          }
          unitPrice = variant.price;

          // Subtract variant stock
          await tx.productVariant.update({
            where: { id: variant.id },
            data: { stock: { decrement: cartItem.quantity } },
          });
        } else {
          if (product.stockQuantity < cartItem.quantity) {
            throw new BadRequestException(
              `Insufficient stock for product "${product.name}". Available: ${product.stockQuantity}, Requested: ${cartItem.quantity}`
            );
          }

          // Subtract product stock
          await tx.product.update({
            where: { id: product.id },
            data: { stockQuantity: { decrement: cartItem.quantity } },
          });
        }

        const itemTotal = unitPrice.mul(cartItem.quantity);
        subtotal = subtotal.add(itemTotal);

        itemsToCreate.push({
          productId: product.id,
          variantId: cartItem.variantId,
          quantity: cartItem.quantity,
          unitPrice,
        });
      }

      // 2. Validate Coupon / Discount (Ported from Spa Ceylon orderController.js)
      let discountAmount = new Prisma.Decimal(0);
      let couponId: string | null = null;

      if (dto.couponCode) {
        const uppercaseCode = dto.couponCode.toUpperCase().trim();
        const coupon = await tx.coupon.findUnique({ where: { code: uppercaseCode } });

        if (coupon && coupon.isActive) {
          const now = new Date();
          const validDates = (!coupon.startDate || now >= coupon.startDate) && (!coupon.endDate || now <= coupon.endDate);
          const validLimit = coupon.usageLimit === null || coupon.usageCount < coupon.usageLimit;
          const validMinOrder = coupon.minOrderValue === null || subtotal.gte(coupon.minOrderValue);

          if (validDates && validLimit && validMinOrder) {
            const val = Number(coupon.value);
            const subtotalNum = subtotal.toNumber();
            let rawDiscount = coupon.type === 'percentage' ? subtotalNum * (val / 100) : val;

            if (coupon.maxDiscount !== null && rawDiscount > Number(coupon.maxDiscount)) {
              rawDiscount = Number(coupon.maxDiscount);
            }
            if (rawDiscount > subtotalNum) {
              rawDiscount = subtotalNum;
            }

            discountAmount = new Prisma.Decimal(rawDiscount.toFixed(2));
            couponId = coupon.id;

            // Increment usage count
            await tx.coupon.update({
              where: { id: coupon.id },
              data: { usageCount: { increment: 1 } },
            });
          }
        }
      }

      const shippingFee = new Prisma.Decimal(dto.shippingFee || 0);
      const taxAmount = new Prisma.Decimal(dto.taxAmount || 0);
      const finalTotal = subtotal.sub(discountAmount).add(shippingFee).add(taxAmount);

      const orderNumber = this.generateOrderNumber();
      const paymentMethod = dto.paymentMethod || 'cod';

      // 3. Create Order
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId,
          status: 'pending',
          totalAmount: finalTotal.gte(0) ? finalTotal : new Prisma.Decimal(0),
          shippingFee,
          taxAmount,
          discountAmount,
          couponId,
          offerId: dto.offerId || null,
          shippingAddress: dto.shippingAddress as any,
          paymentStatus: paymentMethod === 'cod' ? 'unpaid' : 'paid',
          paymentMethod,
          items: {
            create: itemsToCreate.map((item) => ({
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
            })),
          },
          timeline: {
            create: {
              status: 'order_created',
              note: `Order #${orderNumber} placed via ${paymentMethod.toUpperCase()}`,
            },
          },
        },
        include: {
          items: {
            include: {
              product: true,
              variant: true,
            },
          },
          timeline: true,
        },
      });

      // 4. Emit domain event
      this.eventEmitter.emit('order.completed', {
        orderId: order.id,
        orderNumber: order.orderNumber,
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

    // 5. Send Email Receipt
    if (user && user.email) {
      await this.emailService.sendPaymentReceiptEmail(user.email, user.fullName, resultOrder);
    }

    return resultOrder;
  }

  async getOrders(userId: string, role: string) {
    const adminRoles = ['admin', 'staff', 'super_admin', 'order_manager', 'support_agent'];
    if (adminRoles.includes(role)) {
      return this.prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, email: true, fullName: true },
          },
          timeline: true,
          coupon: { select: { code: true } },
        },
      });
    }

    return this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        timeline: true,
        coupon: { select: { code: true } },
      },
    });
  }

  async getOrderDetails(orderId: string, userId: string, role: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
        user: {
          select: { id: true, email: true, fullName: true },
        },
        timeline: {
          orderBy: { createdAt: 'asc' },
        },
        coupon: true,
        refundRequests: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    const adminRoles = ['admin', 'staff', 'super_admin', 'order_manager', 'support_agent'];
    if (order.userId !== userId && !adminRoles.includes(role)) {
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

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { status: dto.status },
      });

      await tx.orderTimeline.create({
        data: {
          orderId,
          status: dto.status,
          note: `Order status updated to ${dto.status}`,
        },
      });

      return updated;
    });
  }

  async updatePaymentStatus(orderId: string, dto: UpdatePaymentStatusDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { paymentStatus: dto.paymentStatus },
      });

      await tx.orderTimeline.create({
        data: {
          orderId,
          status: `payment_${dto.paymentStatus}`,
          note: `Payment status updated to ${dto.paymentStatus}`,
        },
      });

      return updated;
    });
  }
}
