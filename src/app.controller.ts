import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  async getHealth() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'UP',
        database: 'connected',
        timestamp: new Date().toISOString(),
      };
    } catch (e) {
      throw new ServiceUnavailableException({
        status: 'DOWN',
        database: 'disconnected',
        error: e.message,
        timestamp: new Date().toISOString(),
      });
    }
  }
}
