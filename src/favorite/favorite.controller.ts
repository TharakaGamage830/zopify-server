import { Controller, Get, Post, Delete, Param, UseGuards } from '@nestjs/common';
import { FavoriteService } from './favorite.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';

@Controller('api/v1/favorites')
@UseGuards(JwtAuthGuard)
export class FavoriteController {
  constructor(private readonly favoriteService: FavoriteService) {}

  @Get()
  async getFavorites(@GetUser('id') userId: string) {
    return this.favoriteService.getUserFavorites(userId);
  }

  @Post(':productId')
  async addFavorite(
    @GetUser('id') userId: string,
    @Param('productId') productId: string,
  ) {
    return this.favoriteService.addFavorite(userId, productId);
  }

  @Delete(':productId')
  async removeFavorite(
    @GetUser('id') userId: string,
    @Param('productId') productId: string,
  ) {
    return this.favoriteService.removeFavorite(userId, productId);
  }
}
