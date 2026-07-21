import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Headers,
  UseGuards,
} from '@nestjs/common';
import { CartService } from './cart.service.js';
import { AddToCartDto } from './dto/add-to-cart.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { GetUser } from '../auth/decorators/get-user.decorator.js';

@Controller('api/v1/cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  async getCart(
    @GetUser('id') userId?: string,
    @Headers('x-session-id') sessionId?: string,
    @Query('sessionId') querySessionId?: string,
  ) {
    const sId = sessionId || querySessionId;
    return this.cartService.getCart(userId, sId);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Post('items')
  async addItem(
    @Body() dto: AddToCartDto,
    @GetUser('id') userId?: string,
    @Headers('x-session-id') sessionId?: string,
  ) {
    const sId = dto.sessionId || sessionId;
    return this.cartService.addItem({ ...dto, sessionId: sId }, userId);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Patch('items/:id')
  async updateItem(
    @Param('id') itemId: string,
    @Body() dto: UpdateCartItemDto,
    @GetUser('id') userId?: string,
    @Headers('x-session-id') sessionId?: string,
    @Query('sessionId') querySessionId?: string,
  ) {
    const sId = sessionId || querySessionId;
    return this.cartService.updateItem(itemId, dto, userId, sId);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Delete('items/:id')
  async removeItem(
    @Param('id') itemId: string,
    @GetUser('id') userId?: string,
    @Headers('x-session-id') sessionId?: string,
    @Query('sessionId') querySessionId?: string,
  ) {
    const sId = sessionId || querySessionId;
    return this.cartService.removeItem(itemId, userId, sId);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Delete()
  async clearCart(
    @GetUser('id') userId?: string,
    @Headers('x-session-id') sessionId?: string,
    @Query('sessionId') querySessionId?: string,
  ) {
    const sId = sessionId || querySessionId;
    return this.cartService.clearCart(userId, sId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('merge')
  async mergeCart(
    @GetUser('id') userId: string,
    @Body('sessionId') sessionId: string,
  ) {
    return this.cartService.mergeCart(userId, sessionId);
  }
}
