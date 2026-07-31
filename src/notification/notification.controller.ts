import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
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

  @Get('broadcasts')
  getBroadcasts() {
    return this.notificationService.getBroadcasts();
  }

  @Post('broadcast')
  createBroadcast(
    @Body()
    dto: {
      title: string;
      message: string;
      type?: string;
      targetAudience?: string;
      targetAudienceLabel?: string;
      scheduledAt?: string;
    },
  ) {
    return this.notificationService.createBroadcast(dto);
  }

  @Delete('broadcasts/:id')
  deleteBroadcast(@Param('id') id: string) {
    return this.notificationService.deleteBroadcast(id);
  }
}
