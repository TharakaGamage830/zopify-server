import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface CreateAuditLogParams {
  userId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, any>;
  ipAddress?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Log an administrative or state-changing action.
   */
  async log(params: CreateAuditLogParams) {
    try {
      const logEntry = await this.prisma.auditLog.create({
        data: {
          userId: params.userId || null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId || null,
          details: params.details || undefined,
          ipAddress: params.ipAddress || null,
        },
      });

      this.logger.log(
        `Audit: [${params.action}] on ${params.entityType}:${params.entityId || 'N/A'} by user:${params.userId || 'system'}`
      );
      return logEntry;
    } catch (error) {
      this.logger.error('Failed to create audit log entry', error);
    }
  }

  /**
   * Fetch paginated audit logs for admin viewing.
   */
  async getAuditLogs(options: { limit?: number; offset?: number; entityType?: string; userId?: string }) {
    const limit = options.limit ? Math.min(Math.max(options.limit, 1), 100) : 50;
    const offset = options.offset || 0;

    const where: any = {};
    if (options.entityType) where.entityType = options.entityType;
    if (options.userId) where.userId = options.userId;

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total, limit, offset };
  }
}
