import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator';

export enum DevicePlatformDto {
  ANDROID = 'ANDROID',
  IOS = 'IOS',
  WEB = 'WEB'
}

export class RequestOtpDto {
  @ApiProperty({
    example: '+919000000001',
    description: 'Registered user mobile number in E.164 or 10-digit Indian format'
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{9,14}$/, {
    message: 'Mobile number must be a valid 10-15 digit phone number.'
  })
  mobileNumber!: string;
}

export class VerifyOtpDto {
  @ApiProperty({ example: '+919000000001' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{9,14}$/, {
    message: 'Mobile number must be a valid 10-15 digit phone number.'
  })
  mobileNumber!: string;

  @ApiProperty({ example: '482910', description: '6-digit verification OTP' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP must be a 6-digit numeric code.' })
  otp!: string;

  @ApiPropertyOptional({ enum: DevicePlatformDto, default: DevicePlatformDto.WEB })
  @IsOptional()
  @IsEnum(DevicePlatformDto)
  platform?: DevicePlatformDto;

  @ApiPropertyOptional({ example: 'Chrome / Admin Console' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

export class LogoutDto {
  @ApiPropertyOptional({ description: 'Optional refresh token or current session logout' })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class BootstrapSuperAdminDto {
  @ApiProperty({ example: 'Acme Operations Pvt Ltd' })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  organizationName!: string;

  @ApiProperty({ example: 'ACME-OPS' })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[A-Za-z0-9_-]+$/)
  organizationCode!: string;

  @ApiProperty({ example: 'System Super Admin' })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  fullName!: string;

  @ApiProperty({ example: '+919000000001' })
  @IsString()
  @Matches(/^\+?[1-9]\d{9,14}$/)
  mobileNumber!: string;

  @ApiPropertyOptional({ example: 'superadmin@example.invalid' })
  @IsOptional()
  @IsEmail()
  email?: string;
}
