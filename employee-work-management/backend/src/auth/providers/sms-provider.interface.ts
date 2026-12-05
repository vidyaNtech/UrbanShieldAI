export interface SmsSendResult {
  providerName: string;
  providerMessageId: string;
  isMock: boolean;
}

export interface SmsProvider {
  sendOtp(mobileNumber: string, otpCode: string, expiresInSeconds: number): Promise<SmsSendResult>;
}

export const SMS_PROVIDER_TOKEN = 'SMS_PROVIDER_TOKEN';
