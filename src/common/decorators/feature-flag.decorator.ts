import { SetMetadata } from '@nestjs/common';

export const FEATURE_KEY = 'featureKey';
export const RequireFeature = (featureKey: string) => SetMetadata(FEATURE_KEY, featureKey);
