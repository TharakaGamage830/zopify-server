export interface ShippingEstimateRequest {
  city: string;
  postalCode?: string;
  district?: string;
  orderTotal?: number;
}

export interface ShippingEstimateResult {
  zone: string;
  shippingFee: number;
  isFreeShipping: boolean;
  freeShippingThreshold: number;
  estimatedDeliveryDate: string; // ISO date string
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  carrier: string;
}

export interface ShippingProvider {
  calculateShipping(request: ShippingEstimateRequest): Promise<ShippingEstimateResult>;
}
