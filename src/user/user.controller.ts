import {
  Controller,
  Get,
  Patch,
  Post,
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
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { GetUser } from '../auth/decorators/get-user.decorator.js';
import { UserService } from './user.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { CreateAddressDto } from './dto/create-address.dto.js';
import { UpdateAddressDto } from './dto/update-address.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserRole } from '@prisma/client';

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

@Controller('api/v1/users')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('profile')
  getProfile(@GetUser('id') userId: string) {
    return this.userService.getProfile(userId);
  }

  @Patch('profile')
  updateProfile(@GetUser('id') userId: string, @Body() dto: UpdateProfileDto) {
    return this.userService.updateProfile(userId, dto);
  }

  @Get('addresses')
  getAddresses(@GetUser('id') userId: string) {
    return this.userService.getAddresses(userId);
  }

  @Post('addresses')
  createAddress(@GetUser('id') userId: string, @Body() dto: CreateAddressDto) {
    return this.userService.createAddress(userId, dto);
  }

  @Patch('addresses/:id')
  updateAddress(
    @GetUser('id') userId: string,
    @Param('id') addressId: string,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.userService.updateAddress(userId, addressId, dto);
  }

  @Delete('addresses/:id')
  deleteAddress(@GetUser('id') userId: string, @Param('id') addressId: string) {
    return this.userService.deleteAddress(userId, addressId);
  }

  @Patch('addresses/:id/default')
  setDefaultAddress(@GetUser('id') userId: string, @Param('id') addressId: string) {
    return this.userService.setDefaultAddress(userId, addressId);
  }

  @Post('avatar')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
      fileFilter: imageFileFilter,
    }),
  )
  uploadAvatar(@GetUser('id') userId: string, @UploadedFile() file: any) {
    return this.userService.uploadAvatar(userId, file);
  }

  // --- Admin/Staff User Management Endpoints ---

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin, UserRole.staff)
  getAllUsers(@Query('role') role?: UserRole) {
    return this.userService.getAllUsers(role);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  createUser(@Body() dto: CreateUserDto) {
    return this.userService.createUser(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  updateUser(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.userService.updateUser(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  deleteUser(@Param('id') id: string) {
    return this.userService.deleteUser(id);
  }
}
