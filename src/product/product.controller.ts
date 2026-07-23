import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { GetUser } from '../auth/decorators/get-user.decorator.js';
import { ProductService } from './product.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';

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

@Controller('api/v1/products')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() query: QueryProductDto, @GetUser() user: any) {
    const isAdminOrStaff = user ? ['admin', 'staff'].includes(user.role) : false;
    return this.productService.findAll(query, isAdminOrStaff);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id') id: string, @GetUser() user: any) {
    const isAdminOrStaff = user ? ['admin', 'staff'].includes(user.role) : false;
    return this.productService.findOne(id, isAdminOrStaff);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'staff')
  create(@Body() dto: CreateProductDto) {
    return this.productService.create(dto);
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'staff')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
      fileFilter: imageFileFilter,
    }),
  )
  uploadFile(
    @UploadedFile() file: any,
    @Query('slug') productSlug?: string,
  ) {
    return this.productService.uploadImage(file, productSlug);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'staff')
  update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'staff')
  remove(@Param('id') id: string) {
    return this.productService.remove(id);
  }
}
