import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser, JwtAccessPayload, RoleCodeType } from '../common/types/auth.types';
import { loadAppConfig } from '../config/env.config';
import { PrismaService } from '../prisma/prisma.service';
import type {
  BootstrapSuperAdminDto,
  RequestOtpDto,
  VerifyOtpDto
} from './dto/auth.dto';
import { SMS_PROVIDER_TOKEN, type SmsProvider } from './providers/sms-provider.interface';

export interface RequestMetadata {
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuthService {
  private readonly config = loadAppConfig();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly auditService: AuditService,
    @Inject(SMS_PROVIDER_TOKEN) private readonly smsProvider: SmsProvider
  ) {}

  normalizeMobileNumber(raw: string): string {
    const cleaned = raw.trim().replace(/[^\d+]/g, '');
    if (cleaned.startsWith('+')) {
      return cleaned;
    }
    if (cleaned.length === 10) {
      return `+91${cleaned}`;
    }
    return `+${cleaned}`;
  }

  private hashOtp(otp: string, salt: string): string {
    return createHmac('sha256', this.config.otpHmacPepper)
      .update(`${salt}:${otp}`)
      .digest('hex');
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private safeEqualStrings(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  async requestOtp(dto: RequestOtpDto, meta: RequestMetadata) {
    const mobileNumber = this.normalizeMobileNumber(dto.mobileNumber);

    const user = await this.prisma.user.findUnique({
      where: { mobileNumber },
      include: { userRoles: { include: { role: true } } }
    });

    if (!user) {
      throw new UnauthorizedException('Account not found for the provided mobile number.');
    }

    if (user.status !== 'ACTIVE') {
      await this.auditService.log({
        organizationId: user.organizationId,
        branchId: user.branchId,
        actorUserId: user.id,
        action: 'OTP_REQUEST_BLOCKED_INACTIVE',
        resourceType: 'auth',
        resourceId: user.id,
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { status: user.status }
      });
      throw new ForbiddenException(`Account is ${user.status.toLowerCase()}. Contact Super Admin.`);
    }

    const now = new Date();
    const windowStart = new Date(now.getTime() - this.config.otpRateLimitWindowSeconds * 1000);

    const recentRequests = await this.prisma.otpVerification.findMany({
      where: {
        mobileNumber,
        createdAt: { gte: windowStart }
      },
      orderBy: { createdAt: 'desc' }
    });

    if (recentRequests.length >= this.config.otpRateLimitMaxRequests) {
      await this.auditService.log({
        organizationId: user.organizationId,
        branchId: user.branchId,
        actorUserId: user.id,
        action: 'OTP_RATE_LIMIT_EXCEEDED',
        resourceType: 'otp_verification',
        resourceId: mobileNumber,
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      });
      throw new HttpException(
        'Too many OTP requests. Please wait before requesting another code.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    if (recentRequests.length > 0) {
      const latest = recentRequests[0];
      const elapsedSeconds = (now.getTime() - latest.createdAt.getTime()) / 1000;
      if (elapsedSeconds < this.config.otpResendCooldownSeconds) {
        const waitSeconds = Math.ceil(this.config.otpResendCooldownSeconds - elapsedSeconds);
        throw new HttpException(
          `Please wait ${waitSeconds}s before requesting another OTP.`,
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
    }

    // Invalidate previous active OTPs for this mobile number
    await this.prisma.otpVerification.updateMany({
      where: {
        mobileNumber,
        consumedAt: null
      },
      data: {
        consumedAt: now
      }
    });

    const otpCode = randomInt(100000, 1000000).toString();
    const otpSalt = randomBytes(16).toString('hex');
    const otpHash = this.hashOtp(otpCode, otpSalt);
    const expiresAt = new Date(now.getTime() + this.config.otpTtlSeconds * 1000);

    const verification = await this.prisma.otpVerification.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        mobileNumber,
        otpHash,
        otpSalt,
        purpose: 'LOGIN',
        attemptCount: 0,
        maxAttempts: this.config.otpMaxAttempts,
        expiresAt,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null
      }
    });

    const smsResult = await this.smsProvider.sendOtp(
      mobileNumber,
      otpCode,
      this.config.otpTtlSeconds
    );

    await this.auditService.log({
      organizationId: user.organizationId,
      branchId: user.branchId,
      actorUserId: user.id,
      action: 'OTP_REQUESTED',
      resourceType: 'otp_verification',
      resourceId: verification.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        provider: smsResult.providerName,
        isMockProvider: smsResult.isMock
      }
    });

    return {
      message: 'OTP sent to registered mobile number.',
      expiresInSeconds: this.config.otpTtlSeconds,
      resendCooldownSeconds: this.config.otpResendCooldownSeconds,
      smsProviderMode: smsResult.isMock ? 'MOCK_DEV' : 'LIVE'
    };
  }

  async verifyOtp(dto: VerifyOtpDto, meta: RequestMetadata) {
    const mobileNumber = this.normalizeMobileNumber(dto.mobileNumber);
    const now = new Date();

    const record = await this.prisma.otpVerification.findFirst({
      where: {
        mobileNumber,
        consumedAt: null
      },
      orderBy: { createdAt: 'desc' }
    });

    if (!record) {
      throw new UnauthorizedException('No active OTP request found. Please request a new OTP.');
    }

    if (record.lockedAt || record.attemptCount >= record.maxAttempts) {
      throw new HttpException(
        'OTP locked due to too many failed verification attempts. Request a new OTP.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    if (record.expiresAt <= now) {
      throw new UnauthorizedException('OTP has expired. Please request a new code.');
    }

    const candidateHash = this.hashOtp(dto.otp, record.otpSalt);
    const isMatch = this.safeEqualStrings(candidateHash, record.otpHash);

    if (!isMatch) {
      const nextAttempts = record.attemptCount + 1;
      const shouldLock = nextAttempts >= record.maxAttempts;

      await this.prisma.otpVerification.update({
        where: { id: record.id },
        data: {
          attemptCount: nextAttempts,
          lockedAt: shouldLock ? now : null
        }
      });

      await this.auditService.log({
        organizationId: record.organizationId,
        actorUserId: record.userId,
        action: shouldLock ? 'OTP_LOCKED_BRUTE_FORCE' : 'OTP_VERIFY_FAILED',
        resourceType: 'otp_verification',
        resourceId: record.id,
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { attemptCount: nextAttempts, maxAttempts: record.maxAttempts }
      });

      if (shouldLock) {
        throw new HttpException(
          'OTP locked after maximum invalid attempts. Request a new OTP.',
          HttpStatus.TOO_MANY_REQUESTS
        );
      }

      throw new UnauthorizedException('Invalid OTP code.');
    }

    const user = await this.prisma.user.findUnique({
      where: { mobileNumber },
      include: {
        userRoles: { include: { role: true } },
        employeeProfile: true,
        managedDepartments: { where: { isActive: true }, select: { id: true } }
      }
    });

    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException('Account is inactive or suspended.');
    }

    await this.prisma.otpVerification.update({
      where: { id: record.id },
      data: { consumedAt: now }
    });

    const device = await this.prisma.device.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        platform: dto.platform || 'WEB',
        deviceLabel: dto.deviceLabel ?? null,
        lastSeenAt: now
      }
    });

    const rawRefreshToken = randomBytes(32).toString('hex');
    const sessionExpiresAt = new Date(
      now.getTime() + this.config.sessionRefreshTtlDays * 24 * 60 * 60 * 1000
    );

    const session = await this.prisma.userSession.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        refreshTokenHash: this.hashToken(rawRefreshToken),
        deviceId: device.id,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt: sessionExpiresAt
      }
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now }
    });

    const roles = user.userRoles.map((ur) => ur.role.code as RoleCodeType);
    const payload: JwtAccessPayload = {
      sub: user.id,
      orgId: user.organizationId,
      sid: session.id,
      roles
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.jwtAccessSecret,
      expiresIn: this.config.jwtAccessTtlSeconds
    });

    await this.auditService.log({
      organizationId: user.organizationId,
      branchId: user.branchId,
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      resourceType: 'user_session',
      resourceId: session.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { roles, platform: device.platform }
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: this.config.jwtAccessTtlSeconds,
      user: {
        id: user.id,
        organizationId: user.organizationId,
        branchId: user.branchId,
        departmentId: user.employeeProfile?.departmentId ?? user.managedDepartments[0]?.id ?? null,
        mobileNumber: user.mobileNumber,
        fullName: user.fullName,
        email: user.email,
        preferredLanguage: user.preferredLanguage,
        roles
      }
    };
  }

  async logout(user: AuthenticatedUser, meta: RequestMetadata) {
    await this.prisma.userSession.updateMany({
      where: {
        id: user.sessionId,
        userId: user.userId,
        revokedAt: null
      },
      data: {
        revokedAt: new Date()
      }
    });

    await this.auditService.log({
      organizationId: user.organizationId,
      branchId: user.branchId,
      actorUserId: user.userId,
      action: 'LOGOUT',
      resourceType: 'user_session',
      resourceId: user.sessionId,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return { message: 'Logged out successfully.' };
  }

  /**
   * Protected initial Super Admin provisioning endpoint.
   * Disabled by default; requires ALLOW_INITIAL_SUPER_ADMIN_BOOTSTRAP=true,
   * valid x-super-admin-setup-token header, and ZERO existing SUPER_ADMIN users.
   */
  async bootstrapSuperAdmin(
    dto: BootstrapSuperAdminDto,
    setupTokenHeader: string | undefined,
    meta: RequestMetadata
  ) {
    if (!this.config.allowInitialSuperAdminBootstrap || !this.config.superAdminSetupToken) {
      throw new ForbiddenException('Initial Super Admin bootstrap endpoint is disabled.');
    }

    if (!setupTokenHeader || !this.safeEqualStrings(setupTokenHeader, this.config.superAdminSetupToken)) {
      throw new ForbiddenException('Invalid Super Admin setup token.');
    }

    const existingSuperAdminCount = await this.prisma.userRole.count({
      where: { role: { code: 'SUPER_ADMIN' } }
    });

    if (existingSuperAdminCount > 0) {
      throw new ConflictException(
        'Initial Super Admin already exists. Creating additional Super Admins via bootstrap is forbidden.'
      );
    }

    const mobileNumber = this.normalizeMobileNumber(dto.mobileNumber);
    const existingUser = await this.prisma.user.findUnique({ where: { mobileNumber } });
    if (existingUser) {
      throw new BadRequestException('Mobile number is already registered.');
    }

    const organization = await this.prisma.organization.upsert({
      where: { code: dto.organizationCode },
      update: { name: dto.organizationName },
      create: {
        code: dto.organizationCode,
        name: dto.organizationName,
        timezone: 'Asia/Kolkata'
      }
    });

    const rolesToEnsure: Array<{ code: RoleCodeType; name: string }> = [
      { code: 'SUPER_ADMIN', name: 'Super Admin' },
      { code: 'DEPARTMENT_MANAGER', name: 'Department Manager' },
      { code: 'EMPLOYEE', name: 'Employee' }
    ];

    let superAdminRoleId = '';
    for (const r of rolesToEnsure) {
      const role = await this.prisma.role.upsert({
        where: {
          organizationId_code: {
            organizationId: organization.id,
            code: r.code
          }
        },
        update: {},
        create: {
          organizationId: organization.id,
          code: r.code,
          name: r.name
        }
      });
      if (r.code === 'SUPER_ADMIN') {
        superAdminRoleId = role.id;
      }
    }

    const superAdmin = await this.prisma.user.create({
      data: {
        organizationId: organization.id,
        fullName: dto.fullName.trim(),
        mobileNumber,
        email: dto.email?.trim() || null,
        preferredLanguage: 'en',
        status: 'ACTIVE'
      }
    });

    await this.prisma.userRole.create({
      data: {
        organizationId: organization.id,
        userId: superAdmin.id,
        roleId: superAdminRoleId
      }
    });

    await this.auditService.log({
      organizationId: organization.id,
      actorUserId: superAdmin.id,
      action: 'INITIAL_SUPER_ADMIN_BOOTSTRAPPED',
      resourceType: 'user',
      resourceId: superAdmin.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return {
      message: 'Initial Super Admin provisioned successfully.',
      superAdmin: {
        id: superAdmin.id,
        organizationId: organization.id,
        mobileNumber: superAdmin.mobileNumber,
        fullName: superAdmin.fullName
      }
    };
  }
}
