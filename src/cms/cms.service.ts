import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCmsPageDto } from './dto/create-cms.dto';

@Injectable()
export class CmsService {
  constructor(private prisma: PrismaService) {}

  async findAll(publishedOnly = true, type?: string) {
    const where: any = {};
    if (publishedOnly) where.isPublished = true;
    if (type) where.type = type;

    return this.prisma.cmsPage.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async findBySlug(slug: string) {
    const page = await this.prisma.cmsPage.findUnique({ where: { slug } });
    if (!page) throw new NotFoundException('Page not found');
    return page;
  }

  async create(dto: CreateCmsPageDto) {
    const slug = dto.slug.toLowerCase().trim();
    const existing = await this.prisma.cmsPage.findUnique({ where: { slug } });
    if (existing) throw new BadRequestException('CMS page slug must be unique');

    return this.prisma.cmsPage.create({
      data: {
        title: dto.title,
        slug,
        content: dto.content,
        type: dto.type || 'page',
        isPublished: dto.isPublished ?? false,
        sortOrder: dto.sortOrder || 0,
        imageUrl: dto.imageUrl,
      },
    });
  }

  async update(id: string, dto: Partial<CreateCmsPageDto>) {
    const page = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');

    if (dto.slug && dto.slug.toLowerCase().trim() !== page.slug) {
      const existing = await this.prisma.cmsPage.findUnique({ where: { slug: dto.slug.toLowerCase().trim() } });
      if (existing) throw new BadRequestException('CMS page slug must be unique');
    }

    return this.prisma.cmsPage.update({
      where: { id },
      data: {
        title: dto.title,
        slug: dto.slug ? dto.slug.toLowerCase().trim() : undefined,
        content: dto.content,
        type: dto.type,
        isPublished: dto.isPublished,
        sortOrder: dto.sortOrder,
        imageUrl: dto.imageUrl,
      },
    });
  }

  async delete(id: string) {
    const page = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');

    await this.prisma.cmsPage.delete({ where: { id } });
    return { success: true, message: 'Page deleted' };
  }
}
