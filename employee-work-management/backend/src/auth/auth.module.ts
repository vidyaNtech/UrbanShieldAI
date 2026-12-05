import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { loadAppConfig } from '../config/env.config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MockSmsProvider } from './providers/mock-sms.provider';
import { SMS_PROVIDER_TOKEN } from './providers/sms-provider.interface';
import { WebhookSmsProvider } from './providers/webhook-sms.provider';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const config = loadAppConfig();
        return {
          secret: config.jwtAccessSecret,
          signOptions: { expiresIn: config.jwtAccessTtlSeconds }
        };
      }
    })
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    MockSmsProvider,
    WebhookSmsProvider,
    {
      provide: SMS_PROVIDER_TOKEN,
      useFactory: (mock: MockSmsProvider, webhook: WebhookSmsProvider) => {
        const cfg = loadAppConfig();
        return cfg.smsProvider === 'webhook' ? webhook : mock;
      },
      inject: [MockSmsProvider, WebhookSmsProvider]
    }
  ],
  exports: [AuthService, JwtModule]
})
export class AuthModule {}
