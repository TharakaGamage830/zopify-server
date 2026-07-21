import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AddToCartDto } from './dto/add-to-cart.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';

@Injectable()
export class CartService {
  constructor(private prisma: PrismaService) {}

  /**
   * Helper to retrieve or create a cart by userId or sessionId.
   */
  async getOrCreateCart(userId?: string, sessionId?: string) {
    if (!userId && !sessionId) {
      throw new BadRequestException('Either userId or sessionId must be provided');
    }

    let cart = await this.prisma.cart.findFirst({
      where: userId ? { userId } : { sessionId },
      include: {
        items: {
          include: { product: true },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!cart) {
      cart = await this.prisma.cart.create({
        data: userId ? { userId } : { sessionId: sessionId! },
        include: {
          items: {
            include: { product: true },
            orderBy: { id: 'asc' },
          },
        },
      });
    }

    return cart;
  }

  /**
   * Get current cart with product details.
   */
  async getCart(userId?: string, sessionId?: string) {
    return this.getOrCreateCart(userId, sessionId);
  }

  /**
   * Add item to cart. Validates product availability and stock.
   */
  async addItem(dto: AddToCartDto, userId?: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
    });

    if (!product || !product.isActive) {
      throw new NotFoundException('Product not found or inactive');
    }

    const cart = await this.getOrCreateCart(userId, dto.sessionId);

    const existingItem = cart.items.find((i) => i.productId === dto.productId);
    const newQuantity = (existingItem?.quantity || 0) + dto.quantity;

    if (newQuantity > product.stockQuantity) {
      throw new BadRequestException(
        `Requested quantity (${newQuantity}) exceeds available stock (${product.stockQuantity})`
      );
    }

    if (existingItem) {
      await this.prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: newQuantity },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId: dto.productId,
          quantity: dto.quantity,
        },
      });
    }

    return this.getCart(userId, dto.sessionId);
  }

  /**
   * Update quantity of a specific cart item. If qty is 0, item is deleted.
   */
  async updateItem(cartItemId: string, dto: UpdateCartItemDto, userId?: string, sessionId?: string) {
    const cart = await this.getOrCreateCart(userId, sessionId);
    const item = cart.items.find((i) => i.id === cartItemId);

    if (!item) {
      throw new NotFoundException('Cart item not found in your active cart');
    }

    if (dto.quantity <= 0) {
      await this.prisma.cartItem.delete({ where: { id: cartItemId } });
    } else {
      if (dto.quantity > item.product.stockQuantity) {
        throw new BadRequestException(
          `Requested quantity (${dto.quantity}) exceeds available stock (${item.product.stockQuantity})`
        );
      }
      await this.prisma.cartItem.update({
        where: { id: cartItemId },
        data: { quantity: dto.quantity },
      });
    }

    return this.getCart(userId, sessionId);
  }

  /**
   * Remove item from cart.
   */
  async removeItem(cartItemId: string, userId?: string, sessionId?: string) {
    return this.updateItem(cartItemId, { quantity: 0 }, userId, sessionId);
  }

  /**
   * Clear all items in cart.
   */
  async clearCart(userId?: string, sessionId?: string) {
    const cart = await this.getOrCreateCart(userId, sessionId);
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    return this.getCart(userId, sessionId);
  }

  /**
   * Merge guest session cart into logged-in user cart upon authentication.
   */
  async mergeCart(userId: string, sessionId: string) {
    const guestCart = await this.prisma.cart.findUnique({
      where: { sessionId },
      include: { items: { include: { product: true } } },
    });

    if (!guestCart || guestCart.items.length === 0) {
      return this.getOrCreateCart(userId);
    }

    const userCart = await this.getOrCreateCart(userId);

    for (const guestItem of guestCart.items) {
      const existingUserItem = userCart.items.find((i) => i.productId === guestItem.productId);
      const combinedQty = (existingUserItem?.quantity || 0) + guestItem.quantity;
      const maxAllowed = Math.min(combinedQty, guestItem.product.stockQuantity);

      if (existingUserItem) {
        await this.prisma.cartItem.update({
          where: { id: existingUserItem.id },
          data: { quantity: maxAllowed },
        });
      } else {
        await this.prisma.cartItem.create({
          data: {
            cartId: userCart.id,
            productId: guestItem.productId,
            quantity: maxAllowed,
          },
        });
      }
    }

    // Delete temporary guest cart
    await this.prisma.cart.delete({ where: { id: guestCart.id } });

    return this.getCart(userId);
  }
}
