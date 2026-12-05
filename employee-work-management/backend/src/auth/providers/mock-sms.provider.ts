import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { SmsProvider, SmsSendResult } from './sms-provider.interface';

/**
 * [MOCK PROVIDER — LOCAL DEVELOPMENT ONLY]
 * Never used in production (enforced by env.config.ts startup check).
 * Masks OTP codes outside explicit local development logs.
 */
@Injectable()
export class MockSmsProvider implements SmsProvider {
  private readonly logger = new Logger('MOCK_SMS_PROVIDER');

  async sendOtp(mobileNumber: string, otpCode: string, expiresInSeconds: number): Promise<SmsSendResult> {
    const minutes = Math.max(1, Math.round(expiresInSeconds / 60));
    const maskedMobile = `${mobileNumber.slice(0, 4)}****${mobileNumber.slice(-2)}`;

    if (process.env.NODE_ENV === 'development') {
      this.logger.warn(
        `[MOCK SMS - DEV ONLY] To=${maskedMobile} OTP=${otpCode} valid_for=${minutes}m`
      );
    } else {
      this.logger.log(`[MOCK SMS] Dispatched OTP message to ${maskedMobile}`);
    }

    return {
      providerName: 'MOCK_SMS_LOCAL_DEV',
      providerMessageId: `mock_${randomUUID()}`,
      isMock: true
    };
  }
}
