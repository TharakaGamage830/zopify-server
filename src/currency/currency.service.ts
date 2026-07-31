import { Injectable, Logger, BadGatewayException, BadRequestException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

export type TargetCurrency = 'USD' | 'EUR';

export interface ExchangeRatesData {
  base: string; // 'EUR'
  date: string;
  rates: {
    USD: number;
    LKR: number;
    [key: string]: number;
  };
}

export interface CachedRates {
  data: ExchangeRatesData;
  timestamp: number;
}

export interface CurrencyConversionResult {
  baseCurrency: string; // 'LKR'
  targetCurrency: TargetCurrency;
  amountLkr: number;
  convertedAmount: number;
  retailSellingRate: number;
  midMarketRate: number;
  bankSpreadMarkup: string; // '1.5%'
  cached: boolean;
  rateTimestamp: string;
}

@Injectable()
export class CurrencyService {
  private readonly logger = new Logger(CurrencyService.name);

  // 100% Free Open-Source API (No API Key Required)
  private readonly FRANKFURTER_API_URL = 'https://api.frankfurter.app/latest?from=EUR&to=USD,LKR';

  // 24-Hour Cache TTL in milliseconds
  private readonly CACHE_TTL_MS = 24 * 60 * 60 * 1000;

  // Commercial Bank Retail Selling Spread Markup (1.5%)
  private readonly BANK_SELLING_MARKUP = 1.015;

  private cachedRates: CachedRates | null = null;

  constructor(private readonly httpService: HttpService) {}

  /**
   * Fetches latest exchange rates from Frankfurter API with 24-hour in-memory cache.
   */
  private async getRates(): Promise<{ data: ExchangeRatesData; isCached: boolean }> {
    const now = Date.now();

    // Return cached rates if valid (under 24 hours old)
    if (this.cachedRates && now - this.cachedRates.timestamp < this.CACHE_TTL_MS) {
      return { data: this.cachedRates.data, isCached: true };
    }

    try {
      this.logger.log(`Fetching fresh exchange rates from ${this.FRANKFURTER_API_URL}`);
      const response = await firstValueFrom(
        this.httpService.get<ExchangeRatesData>(this.FRANKFURTER_API_URL, {
          timeout: 5000,
        })
      );

      const ratesData = response.data;

      if (!ratesData || !ratesData.rates || !ratesData.rates.LKR || !ratesData.rates.USD) {
        throw new BadGatewayException('Invalid response structure received from Frankfurter API');
      }

      this.cachedRates = {
        data: ratesData,
        timestamp: now,
      };

      return { data: ratesData, isCached: false };
    } catch (error: any) {
      // If public API fails but stale cache exists, fallback gracefully to stale cache
      if (this.cachedRates) {
        this.logger.warn(
          `Frankfurter API fetch failed (${error?.message}). Falling back to stale cached rates.`
        );
        return { data: this.cachedRates.data, isCached: true };
      }

      this.logger.error(`Failed to fetch exchange rates: ${error?.message}`);
      throw new BadGatewayException(
        'Unable to retrieve real-time currency exchange rates. Please try again later.'
      );
    }
  }

  /**
   * Converts LKR amount to target currency ('USD' | 'EUR') using retail bank selling rate.
   * @param amountLkr Amount in Sri Lankan Rupees (LKR)
   * @param target Target currency ('USD' or 'EUR')
   */
  async convertLkrToTarget(amountLkr: number, target: TargetCurrency): Promise<CurrencyConversionResult> {
    if (!amountLkr || isNaN(amountLkr) || amountLkr <= 0) {
      throw new BadRequestException('Amount in LKR must be a positive number');
    }

    const normalizedTarget = target?.toUpperCase() as TargetCurrency;
    if (normalizedTarget !== 'USD' && normalizedTarget !== 'EUR') {
      throw new BadRequestException("Target currency must be either 'USD' or 'EUR'");
    }

    const { data, isCached } = await this.getRates();
    const lkrPerEur = data.rates.LKR; // e.g. 330.50 LKR per 1 EUR
    const usdPerEur = data.rates.USD; // e.g. 1.08 USD per 1 EUR

    let midMarketRate = 0; // Rate of 1 LKR in Target Currency
    let convertedAmount = 0;

    if (normalizedTarget === 'EUR') {
      // Mid-market: 1 EUR = lkrPerEur -> 1 LKR = (1 / lkrPerEur) EUR
      midMarketRate = 1 / lkrPerEur;
      
      // Raw converted EUR = amountLkr / lkrPerEur
      // Applying 1.5% bank selling rate markup (customer receives less target currency):
      convertedAmount = (amountLkr / lkrPerEur) / this.BANK_SELLING_MARKUP;
    } else {
      // Target: 'USD'
      // Mid-market: 1 USD = (lkrPerEur / usdPerEur) LKR -> 1 LKR = (usdPerEur / lkrPerEur) USD
      const lkrPerUsd = lkrPerEur / usdPerEur;
      midMarketRate = 1 / lkrPerUsd;

      // Raw converted USD = (amountLkr / lkrPerUsd)
      // Applying 1.5% bank selling rate markup:
      convertedAmount = (amountLkr / lkrPerUsd) / this.BANK_SELLING_MARKUP;
    }

    const retailSellingRate = midMarketRate / this.BANK_SELLING_MARKUP;

    return {
      baseCurrency: 'LKR',
      targetCurrency: normalizedTarget,
      amountLkr: Number(amountLkr.toFixed(2)),
      convertedAmount: Number(convertedAmount.toFixed(2)),
      retailSellingRate: Number(retailSellingRate.toFixed(8)),
      midMarketRate: Number(midMarketRate.toFixed(8)),
      bankSpreadMarkup: '1.5%',
      cached: isCached,
      rateTimestamp: new Date(this.cachedRates?.timestamp || Date.now()).toISOString(),
    };
  }
}
