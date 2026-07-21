import { Controller, Post, Body } from '@nestjs/common';
import { ShippingService } from './shipping.service.js';
import { ShippingEstimateDto } from './dto/shipping-estimate.dto.js';

@Controller('api/v1/shipping')
export class ShippingController {
  constructor(private readonly shippingService: ShippingService) {}

  @Post('estimate')
  async getEstimate(@Body() request: ShippingEstimateDto) {
    return this.shippingService.calculateShipping(request);
  }
}
