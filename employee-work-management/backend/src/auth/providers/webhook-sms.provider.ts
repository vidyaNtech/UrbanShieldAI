import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import type { SmsProvider, SmsSendResult } from './sms-provider.interface';
import { loadAppConfig } from '../../config/env.config';

/**
 * Configurable HTTP/SMS Gateway adapter for production SMS providers
 * (e.g., MSG91, Twilio, AWS SNS bridge, or enterprise SMS gateway).
 */
@Injectable()
export class WebhookSmsProvider implements SmsProvider {
  private readonly logger = new Logger(WebhookSmsProvider.name);
  private readonly config = loadAppConfig();

  async sendOtp(mobileNumber: string, otpCode: string, expiresInSeconds: number): Promise<SmsSendResult> {
    if (!this.config.smsWebhookUrl || !this.config.smsWebhookApiKey) {
      throw new InternalServerErrorException(
        'SMS gateway credentials are not configured.'
      );
    }

    const minutes = Math.max(1, Math.round(expiresInSeconds / 60));
    const response = await fetch(this.config.smsWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.smsWebhookApiKey}`
      },
      body: JSON.stringify({
        to: mobileNumber,
        senderId: this.config.smsSenderId,
        message: `Your Employee Work Management OTP is ${otpCode}. Valid for ${minutes} minutes.`
      })
    });

    if (!response.ok) {
      this.logger.error(`SMS gateway responded with status ${response.status}`);
      throw new InternalServerErrorException('Failed to dispatch verification OTP via SMS provider.');
    }

    const body = (await response.json().catch(() => ({}))) as { messageId?: string; id?: string };
    return {
      providerName: 'CONFIGURABLE_WEBHOOK_SMS',
      providerMessageId: body.messageId || body.id || `sms_${Date.now()}`,
      isMock: false
    };
  }
}
