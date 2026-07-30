import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '@prisma/client';
import { CategoryService } from './category.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

const imageFileFilter = (req: any, file: any, callback: any) => {
  if (!file.mimetype.match(/^image\/(jpeg|jpg|png|webp|gif|avif|tiff)$/i)) {
    return callback(
      new BadRequestException(
        'Invalid file type. Only image files (JPG, PNG, WEBP, GIF, AVIF, TIFF) are allowed.',
      ),
      false,
    );
  }
  callback(null, true);
};

@Controller('api/v1/categories')
export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}

  @Get()
  getCategories() {
    return this.categoryService.getCategoriesTree();
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  create(@Body() dto: CreateCategoryDto) {
    return this.categoryService.create(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  update(@Param('id') id: string, @Body() dto: UpdateCategoryDto) {
    return this.categoryService.update(id, dto);
  }

  @Post(':id/image')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
      fileFilter: imageFileFilter,
    }),
  )
  uploadImage(@Param('id') id: string, @UploadedFile() file: any) {
    return this.categoryService.uploadImage(id, file);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.catalog_manager, UserRole.admin, UserRole.staff)
  remove(@Param('id') id: string) {
    return this.categoryService.remove(id);
  }
}
