import { Controller, Get, Post, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ReviewService } from './review.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';

@Controller('api/v1')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get('products/:productId/reviews')
  async getProductReviews(@Param('productId') productId: string) {
    return this.reviewService.getProductReviews(productId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('products/:productId/reviews')
  async createReview(
    @Param('productId') productId: string,
    @GetUser('id') userId: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewService.createReview(productId, userId, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('reviews/:id')
  async deleteReview(
    @Param('id') id: string,
    @GetUser('id') userId: string,
    @GetUser('role') role: string,
  ) {
    const isAdmin = role === 'admin' || role === 'staff';
    return this.reviewService.deleteReview(id, userId, isAdmin);
  }
}
