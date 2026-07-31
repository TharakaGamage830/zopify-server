import { Controller, Get, Query, UsePipes, ValidationPipe } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsNumber, IsPositive, IsIn, IsNotEmpty } from 'class-validator';
import { CurrencyService, TargetCurrency } from './currency.service';

export class ConvertCurrencyDto {
  @IsNotEmpty({ message: 'amountLkr query parameter is required' })
  @Type(() => Number)
  @IsNumber({}, { message: 'amountLkr must be a valid number' })
  @IsPositive({ message: 'amountLkr must be greater than 0' })
  amountLkr: number;

  @IsNotEmpty({ message: 'target query parameter is required' })
  @IsIn(['USD', 'EUR', 'usd', 'eur'], {
    message: "target query parameter must be either 'USD' or 'EUR'",
  })
  target: string;
}

@Controller('currency')
export class CurrencyController {
  constructor(private readonly currencyService: CurrencyService) {}

  /**
   * GET /currency/convert?amountLkr=10000&target=USD
   * Real-time currency conversion from LKR base to USD/EUR target using Frankfurter API.
   */
  @Get('convert')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async convertCurrency(@Query() query: ConvertCurrencyDto) {
    const targetCurrency = query.target.toUpperCase() as TargetCurrency;
    return this.currencyService.convertLkrToTarget(query.amountLkr, targetCurrency);
  }
}
