import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

describe('AppController', () => {
  let appController: AppController;
  let prismaMock: any;

  beforeEach(async () => {
    prismaMock = {
      $queryRaw: jest.fn().mockResolvedValue([1]),
    };

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health', () => {
    it('should return health status UP when DB is connected', async () => {
      const res = await appController.getHealth();
      expect(res.status).toBe('UP');
      expect(res.database).toBe('connected');
    });

    it('should throw ServiceUnavailableException when DB connection fails', async () => {
      prismaMock.$queryRaw.mockRejectedValue(new Error('Connection error'));
      await expect(appController.getHealth()).rejects.toThrow();
    });
  });
});
