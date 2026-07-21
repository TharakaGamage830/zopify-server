import {
  Injectable,
  CanActivate,
  ExecutionContext,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FEATURE_KEY } from '../decorators/feature-flag.decorator.js';

@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const featureKey = this.reflector.getAllAndOverride<string>(FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!featureKey) {
      return true; // No feature flag restriction
    }

    const envVarName = `ENABLE_${featureKey.toUpperCase()}`;
    const isEnabled = process.env[envVarName] !== 'false'; // Enabled by default unless explicitly set to 'false'

    if (!isEnabled) {
      throw new NotFoundException(`Feature '${featureKey}' is disabled for this tenant`);
    }

    return true;
  }
}
