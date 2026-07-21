import { Injectable } from '@nestjs/common';
import {
  ShippingProvider,
  ShippingEstimateRequest,
  ShippingEstimateResult,
} from '../common/interfaces/shipping-provider.interface.js';

@Injectable()
export class ShippingService implements ShippingProvider {
  private readonly FREE_SHIPPING_THRESHOLD = 5000; // LKR 5,000

  // Major Colombo metro postal codes / cities
  private readonly colomboMetroCities = [
    'colombo', 'colombo 01', 'colombo 02', 'colombo 03', 'colombo 04', 'colombo 05',
    'colombo 06', 'colombo 07', 'colombo 08', 'colombo 09', 'colombo 10', 'colombo 11',
    'colombo 12', 'colombo 13', 'colombo 14', 'colombo 15', 'nugegoda', 'maharagama',
    'kotte', 'dehiwala', 'mount lavinia', 'rajagiriya', 'kaduwela', 'battaramulla',
  ];

  // Western province major towns
  private readonly westernProvinceCities = [
    'gampaha', 'negombo', 'kalutara', 'panadura', 'ja-ela', 'wattala', 'horana',
    'kiribathgoda', 'kadawatha', 'homagama',
  ];

  async calculateShipping(request: ShippingEstimateRequest): Promise<ShippingEstimateResult> {
    const cityClean = (request.city || '').trim().toLowerCase();
    const orderTotal = request.orderTotal || 0;

    let zone = 'Outstation Sri Lanka';
    let baseFee = 450; // LKR default outstation
    let daysMin = 3;
    let daysMax = 5;
    let carrier = 'Pronto Lanka Express';

    if (this.colomboMetroCities.some((c) => cityClean.includes(c))) {
      zone = 'Colombo Metro';
      baseFee = 250;
      daysMin = 1;
      daysMax = 2;
      carrier = 'Zopify Same-Day / Express Delivery';
    } else if (this.westernProvinceCities.some((c) => cityClean.includes(c))) {
      zone = 'Western Province';
      baseFee = 350;
      daysMin = 2;
      daysMax = 3;
      carrier = 'Zopify Express Logistics';
    }

    const isFreeShipping = orderTotal >= this.FREE_SHIPPING_THRESHOLD;
    const finalFee = isFreeShipping ? 0 : baseFee;

    // Compute estimated delivery date
    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() + daysMax);

    return {
      zone,
      shippingFee: finalFee,
      isFreeShipping,
      freeShippingThreshold: this.FREE_SHIPPING_THRESHOLD,
      estimatedDeliveryDate: deliveryDate.toISOString(),
      estimatedDaysMin: daysMin,
      estimatedDaysMax: daysMax,
      carrier,
    };
  }
}
