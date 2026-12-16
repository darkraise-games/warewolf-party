import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { accessTokenClaims, isClaimObject } from './access-token-claims';
import { jwtSecret } from './jwt-secret';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, jwtService: JwtService) {
    const secret = jwtSecret(configService, 'access');
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKeyProvider: (
        _request: unknown,
        token: string,
        done: (error: Error | null, secret?: string) => void,
      ) => {
        // The verifier dereferences null payloads before calling validate.
        let payload: unknown;
        try {
          payload = jwtService.decode(token);
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          done(new UnauthorizedException('Invalid access token'));
          return;
        }
        if (!isClaimObject(payload)) {
          done(new UnauthorizedException('Invalid access token'));
          return;
        }
        done(null, secret);
      },
      algorithms: ['HS256'],
    });
  }

  async validate(payload: unknown) {
    return { id: accessTokenClaims(payload).subject };
  }
}
