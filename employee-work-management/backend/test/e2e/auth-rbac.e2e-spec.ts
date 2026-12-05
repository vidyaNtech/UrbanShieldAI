import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { SMS_PROVIDER_TOKEN, type SmsProvider } from '../../src/auth/providers/sms-provider.interface';
import { PrismaService } from '../../src/prisma/prisma.service';
import { InMemoryPrismaService } from '../support/in-memory-prisma';

describe('Phase 1 Auth, OTP Security & RBAC (E2E)', () => {
  let app: INestApplication;
  let prisma: InMemoryPrismaService;
  let capturedOtps: Array<{ mobileNumber: string; otpCode: string }> = [];

  const testSmsProvider: SmsProvider = {
    sendOtp: async (mobileNumber: string, otpCode: string) => {
      capturedOtps.push({ mobileNumber, otpCode });
      return {
        providerName: 'TEST_CAPTURE_SMS',
        providerMessageId: `test_${Date.now()}`,
        isMock: true
      };
    }
  };

  let adminId = '';
  let managerId = '';
  let employeeId = '';

  beforeAll(async () => {
    process.env.ALLOW_INITIAL_SUPER_ADMIN_BOOTSTRAP = 'true';
    process.env.SUPER_ADMIN_SETUP_TOKEN = 'test-bootstrap-token-32-chars-minimum';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
    process.env.OTP_RATE_LIMIT_MAX_REQUESTS = '5';
    process.env.OTP_MAX_ATTEMPTS = '3';

    prisma = new InMemoryPrismaService();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(SMS_PROVIDER_TOKEN)
      .useValue(testSmsProvider)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true
      })
    );
    await app.init();

    // Seed org, roles, manager, and employee directly (0 Super Admins initially so we test bootstrap too)
    const org = await prisma.organization.upsert({
      where: { code: 'ACME-TEST' },
      update: {},
      create: { code: 'ACME-TEST', name: 'Acme Test Org' }
    });

    const mgrRole = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: org.id, code: 'DEPARTMENT_MANAGER' } },
      update: {},
      create: { organizationId: org.id, code: 'DEPARTMENT_MANAGER', name: 'Department Manager' }
    });

    const empRole = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: org.id, code: 'EMPLOYEE' } },
      update: {},
      create: { organizationId: org.id, code: 'EMPLOYEE', name: 'Employee' }
    });

    const opsDept = await prisma.department.create({
      data: { organizationId: org.id, code: 'OPS', name: 'Operations' }
    });

    const mgrUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        mobileNumber: '+919000000002',
        fullName: 'Dept Manager',
        status: 'ACTIVE'
      }
    });
    managerId = mgrUser.id;
    await prisma.userRole.create({
      data: { organizationId: org.id, userId: mgrUser.id, roleId: mgrRole.id }
    });
    opsDept.managerUserId = mgrUser.id;

    const empUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        mobileNumber: '+919000000003',
        fullName: 'Field Employee',
        status: 'ACTIVE'
      }
    });
    employeeId = empUser.id;
    await prisma.userRole.create({
      data: { organizationId: org.id, userId: empUser.id, roleId: empRole.id }
    });
    await prisma.employeeProfile.create({
      data: {
        organizationId: org.id,
        userId: empUser.id,
        employeeCode: 'EMP-003',
        departmentId: opsDept.id,
        managerUserId: mgrUser.id,
        designation: 'Technician',
        joiningDate: new Date('2025-01-01')
      }
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces protected one-time Super Admin bootstrap and blocks creating a second Super Admin', async () => {
    // Missing or wrong token rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap-super-admin')
      .set('x-super-admin-setup-token', 'wrong-token')
      .send({
        organizationName: 'Acme Test Org',
        organizationCode: 'ACME-TEST',
        fullName: 'Attacker Admin',
        mobileNumber: '+919000000099'
      })
      .expect(403);

    // Valid first bootstrap succeeds
    const created = await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap-super-admin')
      .set('x-super-admin-setup-token', 'test-bootstrap-token-32-chars-minimum')
      .send({
        organizationName: 'Acme Test Org',
        organizationCode: 'ACME-TEST',
        fullName: 'Initial Super Admin',
        mobileNumber: '+919000000001'
      })
      .expect(201);

    adminId = created.body.superAdmin.id;
    expect(adminId).toBeDefined();

    // Second bootstrap attempt is strictly blocked (409 Conflict)
    await request(app.getHttpServer())
      .post('/api/v1/auth/bootstrap-super-admin')
      .set('x-super-admin-setup-token', 'test-bootstrap-token-32-chars-minimum')
      .send({
        organizationName: 'Acme Test Org',
        organizationCode: 'ACME-TEST',
        fullName: 'Second Super Admin',
        mobileNumber: '+919000000098'
      })
      .expect(409);
  });

  it('stores only salted HMAC OTP hashes (never plaintext), enforces brute-force lockout, and validates RBAC + session logout', async () => {
    capturedOtps = [];

    // 1. Super Admin requests OTP
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ mobileNumber: '+919000000001' })
      .expect(200);

    expect(capturedOtps.length).toBe(1);
    const adminOtp = capturedOtps[0].otpCode;

    // Verify zero plaintext OTP stored in database record
    const otpRecord = prisma.otpVerifications[prisma.otpVerifications.length - 1];
    expect(otpRecord.otpHash).toBeDefined();
    expect(otpRecord.otpHash).not.toBe(adminOtp);
    expect(JSON.stringify(otpRecord)).not.toContain(adminOtp);

    // 2. Super Admin verifies OTP -> gets token + access to /audit-logs
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000001', otp: adminOtp, platform: 'WEB' })
      .expect(200);

    const adminToken = adminLogin.body.accessToken as string;
    expect(adminToken).toBeDefined();
    expect(adminLogin.body.user.roles).toContain('SUPER_ADMIN');

    await request(app.getHttpServer())
      .get('/api/v1/auth/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 3. Employee OTP brute-force lockout after 3 invalid guesses
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ mobileNumber: '+919000000003' })
      .expect(200);

    const empOtp = capturedOtps[capturedOtps.length - 1].otpCode;
    const wrongOtp = empOtp === '000000' ? '999999' : '000000';

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000003', otp: wrongOtp })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000003', otp: wrongOtp })
      .expect(401);
    // 3rd bad guess locks OTP -> 429
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000003', otp: wrongOtp })
      .expect(429);

    // Even valid OTP now blocked because locked -> must request fresh OTP
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000003', otp: empOtp })
      .expect(429);

    // 4. Fresh OTP for Employee succeeds; Employee is blocked from Super Admin endpoints
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ mobileNumber: '+919000000003' })
      .expect(200);
    const freshEmpOtp = capturedOtps[capturedOtps.length - 1].otpCode;

    const empLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000003', otp: freshEmpOtp, platform: 'ANDROID' })
      .expect(200);

    const empToken = empLogin.body.accessToken as string;

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(200);

    // Employee denied Super Admin audit-logs -> 403 and RBAC_ACCESS_DENIED recorded in audit logs
    await request(app.getHttpServer())
      .get('/api/v1/auth/audit-logs')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(403);

    expect(prisma.auditLogs.some((l) => l.action === 'RBAC_ACCESS_DENIED' && l.actorUserId === employeeId)).toBe(true);

    // 5. Logout revokes session immediately -> old JWT rejected with 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${empToken}`)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(401);

    // 6. Suspended user cannot request OTP or use existing JWT
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ mobileNumber: '+919000000002' })
      .expect(200);
    const mgrOtp = capturedOtps[capturedOtps.length - 1].otpCode;
    const mgrLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ mobileNumber: '+919000000002', otp: mgrOtp })
      .expect(200);
    const mgrToken = mgrLogin.body.accessToken as string;

    await prisma.user.update({ where: { id: managerId }, data: { status: 'SUSPENDED' } });

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ mobileNumber: '+919000000002' })
      .expect(403);

    // 7. Rate-limit blocks > 5 OTP requests in sliding window
    await prisma.user.update({ where: { id: managerId }, data: { status: 'ACTIVE' } });
    for (let i = 0; i < 4; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({ mobileNumber: '+919000000002' })
        .expect(200);
    }
    // 6th request inside window fails with 429
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ mobileNumber: '+919000000002' })
      .expect(429);
  });
});
