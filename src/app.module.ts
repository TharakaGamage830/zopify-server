import 'dotenv/config';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { CategoryModule } from './category/category.module';
import { ProductModule } from './product/product.module';
import { OrderModule } from './order/order.module';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { NotificationModule } from './notification/notification.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { StorageModule } from './common/storage/storage.module';
import { EmailModule } from './common/email/email.module';
import { PaymentsModule } from './payments/payments.module';
import { CartModule } from './cart/cart.module';
import { ShippingModule } from './shipping/shipping.module';
import { SearchModule } from './common/search/search.module';
import { AuditModule } from './common/audit/audit.module';
import { ContactModule } from './contact/contact.module';
import { PackageModule } from './package/package.module';
import { BannerModule } from './banner/banner.module';
import { InventoryModule } from './inventory/inventory.module';
import { VariantModule } from './variant/variant.module';
import { TaxModule } from './tax/tax.module';
import { CouponModule } from './coupon/coupon.module';
import { ReviewModule } from './review/review.module';
import { FavoriteModule } from './favorite/favorite.module';
import { RefundModule } from './refund/refund.module';
import { CmsModule } from './cms/cms.module';
import { CurrencyModule } from './currency/currency.module';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { FeatureFlagGuard } from './common/guards/feature-flag.guard';

const optionalModules = [];
if (process.env.ENABLE_LOYALTY === 'true') {
  optionalModules.push(LoyaltyModule);
}
if (process.env.ENABLE_NOTIFICATION === 'true') {
  optionalModules.push(
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
      },
    }),
    NotificationModule,
  );
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{
      ttl: 60000,
      limit: 100,
    }]),
    PrismaModule,
    StorageModule,
    EmailModule,
    AuthModule,
    UserModule,
    CategoryModule,
    ProductModule,
    OrderModule,
    DashboardModule,
    PaymentsModule,
    CartModule,
    ShippingModule,
    SearchModule,
    AuditModule,
    ContactModule,
    PackageModule,
    BannerModule,
    InventoryModule,
    VariantModule,
    TaxModule,
    CouponModule,
    ReviewModule,
    FavoriteModule,
    RefundModule,
    CmsModule,
    CurrencyModule,
    ...optionalModules,
  ],

  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: FeatureFlagGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule { }

