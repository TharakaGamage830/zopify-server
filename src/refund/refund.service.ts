import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRefundRequestDto, UpdateRefundStatusDto } from './dto/create-refund.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class RefundService {
  constructor(private prisma: PrismaService) {}

  async createRefundRequest(userId: string, dto: CreateRefundRequestDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
    });

    if (!order) throw new NotFoundException('Order not found');
    if (order.userId !== userId) throw new ForbiddenException('Not authorized for this order');

    const existing = await this.prisma.refundRequest.findFirst({
      where: { orderId: dto.orderId, status: { in: ['requested', 'approved'] } },
    });

    if (existing) {
      throw new BadRequestException('A refund request for this order is already pending or approved');
    }

    return this.prisma.refundRequest.create({
      data: {
        orderId: dto.orderId,
        userId,
        reason: dto.reason,
        refundAmount: dto.refundAmount ? new Prisma.Decimal(dto.refundAmount) : order.totalAmount,
      },
    });
  }

  async getRefundRequests(userId: string, isAdmin = false) {
    if (isAdmin) {
      return this.prisma.refundRequest.findMany({
        include: {
          order: true,
          user: { select: { id: true, email: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    return this.prisma.refundRequest.findMany({
      where: { userId },
      include: { order: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateRefundStatus(id: string, dto: UpdateRefundStatusDto) {
    const refund = await this.prisma.refundRequest.findUnique({
      where: { id },
      include: { order: { include: { items: true } } },
    });

    if (!refund) throw new NotFoundException('Refund request not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.refundRequest.update({
        where: { id },
        data: {
          status: dto.status,
          adminNotes: dto.adminNotes,
          refundAmount: dto.refundAmount !== undefined ? new Prisma.Decimal(dto.refundAmount) : undefined,
        },
      });

      if (dto.status === 'completed') {
        await tx.order.update({
          where: { id: refund.orderId },
          data: { status: 'refunded', paymentStatus: 'refunded' },
        });

        // Restore stock
        for (const item of refund.order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          });

          if (item.variantId) {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stock: { increment: item.quantity } },
            });
          }
        }
      }

      return updated;
    });
  }
}
