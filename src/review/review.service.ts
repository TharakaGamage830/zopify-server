import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class ReviewService {
  constructor(private prisma: PrismaService) {}

  async getProductReviews(productId: string) {
    return this.prisma.review.findMany({
      where: { productId, isApproved: true },
      include: {
        user: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createReview(productId: string, userId: string, dto: CreateReviewDto) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    const existing = await this.prisma.review.findUnique({
      where: {
        productId_userId: { productId, userId },
      },
    });

    if (existing) {
      throw new BadRequestException('You have already submitted a review for this product');
    }

    const review = await this.prisma.review.create({
      data: {
        productId,
        userId,
        rating: dto.rating,
        comment: dto.comment,
        images: dto.images ? JSON.stringify(dto.images) : '[]',
      },
    });

    await this.updateProductRatingAverage(productId);

    return review;
  }

  async deleteReview(id: string, userId: string, isAdmin = false) {
    const review = await this.prisma.review.findUnique({ where: { id } });
    if (!review) throw new NotFoundException('Review not found');

    if (review.userId !== userId && !isAdmin) {
      throw new BadRequestException('Not authorized to delete this review');
    }

    await this.prisma.review.delete({ where: { id } });
    await this.updateProductRatingAverage(review.productId);

    return { success: true, message: 'Review deleted' };
  }

  /**
   * Recalculates average rating and review count (ported from Spa Ceylon review.js calcAverageRatings)
   */
  private async updateProductRatingAverage(productId: string) {
    const aggregate = await this.prisma.review.aggregate({
      where: { productId, isApproved: true },
      _count: { id: true },
      _avg: { rating: true },
    });

    const count = aggregate._count.id;
    const avg = aggregate._avg.rating ? new Prisma.Decimal(aggregate._avg.rating.toFixed(2)) : null;

    await this.prisma.product.update({
      where: { id: productId },
      data: {
        reviewCount: count,
        avgRating: avg,
      },
    });
  }
}
