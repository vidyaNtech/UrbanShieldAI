import 'dotenv/config';
import { PrismaClient, RoleCode, UserStatus } from '@prisma/client';

const prisma = new PrismaClient();

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

async function main(): Promise<void> {
  const orgName = process.env.SEED_ORG_NAME?.trim() || 'Acme Operations Pvt Ltd';
  const orgCode = process.env.SEED_ORG_CODE?.trim() || 'ACME-OPS';
  const superAdminName = process.env.SEED_SUPER_ADMIN_NAME?.trim() || 'System Super Admin';
  const superAdminMobile = normalizeMobile(process.env.SEED_SUPER_ADMIN_MOBILE?.trim() || '+919000000001');
  const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim() || 'superadmin@example.invalid';

  const organization = await prisma.organization.upsert({
    where: { code: orgCode },
    update: { name: orgName, isActive: true },
    create: {
      name: orgName,
      code: orgCode,
      timezone: 'Asia/Kolkata',
      isActive: true
    }
  });

  const headOffice = await prisma.branch.upsert({
    where: {
      organizationId_code: {
        organizationId: organization.id,
        code: 'HQ'
      }
    },
    update: { isActive: true },
    create: {
      organizationId: organization.id,
      code: 'HQ',
      name: 'Headquarters',
      city: 'Bengaluru',
      state: 'Karnataka',
      isActive: true
    }
  });

  const roleDefinitions: Array<{ code: RoleCode; name: string; description: string }> = [
    {
      code: RoleCode.SUPER_ADMIN,
      name: 'Super Admin',
      description: 'Single highest-privilege administrator: manages departments, employees, task assignments, and work approvals.'
    },
    {
      code: RoleCode.DEPARTMENT_MANAGER,
      name: 'Department Manager',
      description: 'Scoped read visibility across assigned department employees, tasks, and attendance; cannot assign tasks or approve work.'
    },
    {
      code: RoleCode.EMPLOYEE,
      name: 'Employee',
      description: 'Standard employee: accesses only own tasks, submissions, attendance, and authorized conversations.'
    }
  ];

  const roleMap = new Map<RoleCode, string>();
  for (const def of roleDefinitions) {
    const role = await prisma.role.upsert({
      where: {
        organizationId_code: {
          organizationId: organization.id,
          code: def.code
        }
      },
      update: { name: def.name, description: def.description },
      create: {
        organizationId: organization.id,
        code: def.code,
        name: def.name,
        description: def.description
      }
    });
    roleMap.set(def.code, role.id);
  }

  const superAdminRoleId = roleMap.get(RoleCode.SUPER_ADMIN)!;
  const existingSuperAdmin = await prisma.userRole.findFirst({
    where: {
      organizationId: organization.id,
      roleId: superAdminRoleId
    },
    include: { user: true }
  });

  if (!existingSuperAdmin) {
    const superAdminUser = await prisma.user.create({
      data: {
        organizationId: organization.id,
        branchId: headOffice.id,
        mobileNumber: superAdminMobile,
        email: superAdminEmail,
        fullName: superAdminName,
        preferredLanguage: 'en',
        status: UserStatus.ACTIVE
      }
    });

    await prisma.userRole.create({
      data: {
        organizationId: organization.id,
        userId: superAdminUser.id,
        roleId: superAdminRoleId
      }
    });

    await prisma.auditLog.create({
      data: {
        organizationId: organization.id,
        branchId: headOffice.id,
        actorUserId: superAdminUser.id,
        action: 'INITIAL_SUPER_ADMIN_PROVISIONED',
        resourceType: 'user',
        resourceId: superAdminUser.id,
        outcome: 'SUCCESS',
        metadata: {
          source: 'prisma_seed',
          mobileNumber: superAdminMobile
        }
      }
    });

    console.log(`[SEED] Initial Super Admin provisioned: ${superAdminMobile} (id=${superAdminUser.id})`);
  } else {
    console.log(`[SEED] Super Admin already exists (id=${existingSuperAdmin.userId}); skipping creation.`);
  }

  // Optional synthetic non-real demo fixtures for local development only
  if (process.env.SEED_SAMPLE_FIXTURES === 'true') {
    const opsDept = await prisma.department.upsert({
      where: {
        organizationId_code: {
          organizationId: organization.id,
          code: 'OPS'
        }
      },
      update: {},
      create: {
        organizationId: organization.id,
        branchId: headOffice.id,
        code: 'OPS',
        name: 'Field Operations',
        description: 'Synthetic development fixture department'
      }
    });

    const mgrMobile = '+919000000002';
    const mgrUser = await prisma.user.upsert({
      where: { mobileNumber: mgrMobile },
      update: {},
      create: {
        organizationId: organization.id,
        branchId: headOffice.id,
        mobileNumber: mgrMobile,
        email: 'ops.manager.sample@example.invalid',
        fullName: 'Sample Dept Manager',
        preferredLanguage: 'en',
        status: UserStatus.ACTIVE
      }
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: mgrUser.id, roleId: roleMap.get(RoleCode.DEPARTMENT_MANAGER)! } },
      update: {},
      create: {
        organizationId: organization.id,
        userId: mgrUser.id,
        roleId: roleMap.get(RoleCode.DEPARTMENT_MANAGER)!
      }
    });

    await prisma.department.update({
      where: { id: opsDept.id },
      data: { managerUserId: mgrUser.id }
    });

    await prisma.employeeProfile.upsert({
      where: { userId: mgrUser.id },
      update: {},
      create: {
        organizationId: organization.id,
        branchId: headOffice.id,
        userId: mgrUser.id,
        employeeCode: 'EMP-0002',
        departmentId: opsDept.id,
        designation: 'Operations Manager (Sample)',
        joiningDate: new Date('2025-01-15')
      }
    });

    const empMobile = '+919000000003';
    const empUser = await prisma.user.upsert({
      where: { mobileNumber: empMobile },
      update: {},
      create: {
        organizationId: organization.id,
        branchId: headOffice.id,
        mobileNumber: empMobile,
        email: 'employee.sample@example.invalid',
        fullName: 'Sample Field Employee',
        preferredLanguage: 'kn',
        status: UserStatus.ACTIVE
      }
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: empUser.id, roleId: roleMap.get(RoleCode.EMPLOYEE)! } },
      update: {},
      create: {
        organizationId: organization.id,
        userId: empUser.id,
        roleId: roleMap.get(RoleCode.EMPLOYEE)!
      }
    });

    await prisma.employeeProfile.upsert({
      where: { userId: empUser.id },
      update: {},
      create: {
        organizationId: organization.id,
        branchId: headOffice.id,
        userId: empUser.id,
        employeeCode: 'EMP-0003',
        departmentId: opsDept.id,
        managerUserId: mgrUser.id,
        designation: 'Field Technician (Sample)',
        joiningDate: new Date('2025-02-01')
      }
    });

    console.log('[SEED] Synthetic non-real sample manager and employee provisioned.');
  }
}

main()
  .catch((err) => {
    console.error('[SEED] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
