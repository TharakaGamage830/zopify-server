import { Controller, Get, Patch, Post, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UserService } from './user.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';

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
}
