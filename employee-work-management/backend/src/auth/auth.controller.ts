import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Public, Roles } from '../common/decorators/auth.decorators';
import type { AuthenticatedUser } from '../common/types/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import {
  BootstrapSuperAdminDto,
  LogoutDto,
  RequestOtpDto,
  VerifyOtpDto
} from './dto/auth.dto';

@ApiTags('Authentication & Security')
@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService
  ) {}

  @Public()
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request mobile OTP for login (rate-limited, hashed storage only)' })
  @ApiResponse({ status: 200, description: 'OTP dispatched via configured SMS provider.' })
  @ApiResponse({ status: 429, description: 'Cooldown or sliding-window rate limit exceeded.' })
  requestOtp(@Body() dto: RequestOtpDto, @Req() req: Request) {
    return this.authService.requestOtp(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null
    });
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify OTP and establish authenticated JWT + DB session' })
  @ApiResponse({ status: 200, description: 'Authenticated session and access token issued.' })
  @ApiResponse({ status: 401, description: 'Invalid or expired OTP.' })
  @ApiResponse({ status: 429, description: 'OTP locked after max failed attempts.' })
  verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: Request) {
    return this.authService.verifyOtp(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null
    });
  }

  @Public()
  @Post('bootstrap-super-admin')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Protected one-time Super Admin setup (fails if disabled or any Super Admin already exists)'
  })
  @ApiHeader({ name: 'x-super-admin-setup-token', required: true })
  bootstrapSuperAdmin(
    @Body() dto: BootstrapSuperAdminDto,
    @Headers('x-super-admin-setup-token') setupToken: string | undefined,
    @Req() req: Request
  ) {
    return this.authService.bootstrapSuperAdmin(dto, setupToken, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null
    });
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke current authenticated session' })
  logout(@CurrentUser() user: AuthenticatedUser, @Body() _dto: LogoutDto, @Req() req: Request) {
    return this.authService.logout(user, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null
    });
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get currently authenticated user profile and RBAC scope' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  @ApiBearerAuth()
  @Roles('SUPER_ADMIN')
  @Get('audit-logs')
  @ApiOperation({ summary: 'Super Admin only: inspect security and authentication audit logs' })
  async getAuditLogs(@CurrentUser() user: AuthenticatedUser) {
    const logs = await this.prisma.auditLog.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    return { logs };
  }
}
