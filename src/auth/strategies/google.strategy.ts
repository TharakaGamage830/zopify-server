import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    super({
      clientID:
        configService.get<string>('GOOGLE_CLIENT_ID') ||
        'dummy-client-id.apps.googleusercontent.com',
      clientSecret:
        configService.get<string>('GOOGLE_CLIENT_SECRET') ||
        'dummy-client-secret',
      callbackURL:
        configService.get<string>('GOOGLE_CALLBACK_URL') ||
        'http://localhost:3000/api/v1/auth/google/callback',
      scope: ['email', 'profile'],
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ): Promise<any> {
    const { id, displayName, name, emails, photos } = profile;

    const email = emails && emails[0] ? emails[0].value : '';
    const fullName =
      displayName ||
      (name ? `${name.givenName || ''} ${name.familyName || ''}`.trim() : '') ||
      email.split('@')[0];
    const avatarUrl = photos && photos[0] ? photos[0].value : undefined;

    const user = {
      googleId: id,
      email,
      fullName,
      avatarUrl,
    };

    done(null, user);
  }
}
