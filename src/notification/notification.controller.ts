import { Controller, Get, Patch, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { NotificationService } from './notification.service';

@Controller('api/v1/notifications')
@UseGuards(JwtAuthGuard)
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  getNotifications(@GetUser('id') userId: string) {
    return this.notificationService.getNotifications(userId);
  }

  @Patch(':id/read')
  markAsRead(@GetUser('id') userId: string, @Param('id') notificationId: string) {
    return this.notificationService.markAsRead(userId, notificationId);
  }
}
