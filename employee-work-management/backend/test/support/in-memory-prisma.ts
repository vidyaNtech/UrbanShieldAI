import { randomUUID } from 'crypto';

type RowInput = Record<string, unknown>;
type Row = RowInput & { id: string };
type Where = Record<string, unknown>;

/**
 * In-memory relational test double matching the PrismaService Phase 1 API surface
 * for running fast unit & HTTP supertest e2e tests when PostgreSQL is not running locally.
 */
export class InMemoryPrismaService {
  organizations: Row[] = [];
  branches: Row[] = [];
  departments: Row[] = [];
  users: Row[] = [];
  employeeProfiles: Row[] = [];
  roles: Row[] = [];
  userRoles: Row[] = [];
  userSessions: Row[] = [];
  devices: Row[] = [];
  otpVerifications: Row[] = [];
  auditLogs: Row[] = [];

  $connect = async () => {};
  $disconnect = async () => {};
  $queryRaw = async () => [{ '?column?': 1 }];

  private matchWhere(row: Row, where?: Where): boolean {
    if (!where) return true;
    return Object.entries(where).every(([key, val]) => {
      if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        const obj = val as Record<string, unknown>;
        if ('gte' in obj) {
          return new Date(String(row[key])) >= new Date(String(obj.gte));
        }
        if ('in' in obj) {
          return Array.isArray(obj.in) && obj.in.includes(row[key]);
        }
        if (key === 'role' && 'code' in obj) {
          const role = this.roles.find((r) => r.id === row.roleId);
          return role?.code === obj.code;
        }
      }
      if (val === null) return row[key] === null || row[key] === undefined;
      return row[key] === val;
    });
  }

  organization = {
    upsert: async ({
      where,
      update,
      create
    }: {
      where: { code: string };
      update: RowInput;
      create: RowInput;
    }): Promise<Row> => {
      const existing = this.organizations.find((o) => o.code === where.code);
      if (existing) {
        Object.assign(existing, update, { updatedAt: new Date() });
        return existing;
      }
      const created: Row = {
        id: randomUUID(),
        timezone: 'Asia/Kolkata',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...create
      };
      this.organizations.push(created);
      return created;
    }
  };

  department = {
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = { id: randomUUID(), isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
      this.departments.push(rec);
      return rec;
    }
  };

  role = {
    upsert: async ({
      where,
      update,
      create
    }: {
      where: { organizationId_code: { organizationId: string; code: string } };
      update: RowInput;
      create: RowInput;
    }): Promise<Row> => {
      const key = where.organizationId_code;
      const existing = this.roles.find(
        (r) => r.organizationId === key.organizationId && r.code === key.code
      );
      if (existing) {
        Object.assign(existing, update, { updatedAt: new Date() });
        return existing;
      }
      const created: Row = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...create };
      this.roles.push(created);
      return created;
    }
  };

  user = {
    findUnique: async ({
      where,
      include
    }: {
      where: { id?: string; mobileNumber?: string };
      include?: { userRoles?: unknown; employeeProfile?: unknown; managedDepartments?: unknown };
    }): Promise<Row | null> => {
      const user = this.users.find((u) =>
        where.id ? u.id === where.id : u.mobileNumber === where.mobileNumber
      );
      if (!user) return null;
      const out: Row = { ...user };
      if (include?.userRoles) {
        out.userRoles = this.userRoles
          .filter((ur) => ur.userId === user.id)
          .map((ur) => ({
            ...ur,
            role: this.roles.find((r) => r.id === ur.roleId)
          }));
      }
      if (include?.employeeProfile) {
        out.employeeProfile = this.employeeProfiles.find((p) => p.userId === user.id) || null;
      }
      if (include?.managedDepartments) {
        out.managedDepartments = this.departments.filter(
          (d) => d.managerUserId === user.id && d.isActive !== false
        );
      }
      return out;
    },
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = {
        id: randomUUID(),
        branchId: null,
        email: null,
        preferredLanguage: 'en',
        status: 'ACTIVE',
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data
      };
      this.users.push(rec);
      return rec;
    },
    update: async ({ where, data }: { where: { id: string }; data: RowInput }): Promise<Row> => {
      const user = this.users.find((u) => u.id === where.id);
      if (!user) throw new Error('User not found');
      Object.assign(user, data, { updatedAt: new Date() });
      return user;
    }
  };

  employeeProfile = {
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = { id: randomUUID(), isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
      this.employeeProfiles.push(rec);
      return rec;
    }
  };

  userRole = {
    count: async ({ where }: { where?: Where }) =>
      this.userRoles.filter((ur) => this.matchWhere(ur, where)).length,
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = { id: randomUUID(), createdAt: new Date(), ...data };
      this.userRoles.push(rec);
      return rec;
    }
  };

  userSession = {
    findUnique: async ({ where }: { where: { id: string } }) =>
      this.userSessions.find((s) => s.id === where.id) || null,
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = { id: randomUUID(), revokedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data };
      this.userSessions.push(rec);
      return rec;
    },
    updateMany: async ({ where, data }: { where: Where; data: RowInput }) => {
      let count = 0;
      for (const s of this.userSessions) {
        if (this.matchWhere(s, where)) {
          Object.assign(s, data, { updatedAt: new Date() });
          count++;
        }
      }
      return { count };
    }
  };

  device = {
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = { id: randomUUID(), isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
      this.devices.push(rec);
      return rec;
    }
  };

  otpVerification = {
    findMany: async ({ where, orderBy }: { where?: Where; orderBy?: { createdAt?: 'asc' | 'desc' } }) => {
      const rows = this.otpVerifications.filter((o) => this.matchWhere(o, where));
      if (orderBy?.createdAt === 'desc') {
        rows.sort((a, b) => new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime());
      }
      return rows;
    },
    findFirst: async ({ where, orderBy }: { where?: Where; orderBy?: { createdAt?: 'asc' | 'desc' } }) => {
      const rows = await this.otpVerification.findMany({ where, orderBy });
      return rows[0] || null;
    },
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = {
        id: randomUUID(),
        consumedAt: null,
        lockedAt: null,
        createdAt: new Date(),
        ...data
      };
      this.otpVerifications.push(rec);
      return rec;
    },
    update: async ({ where, data }: { where: { id: string }; data: RowInput }): Promise<Row> => {
      const rec = this.otpVerifications.find((o) => o.id === where.id);
      if (!rec) throw new Error('OTP record not found');
      Object.assign(rec, data);
      return rec;
    },
    updateMany: async ({ where, data }: { where: Where; data: RowInput }) => {
      let count = 0;
      for (const o of this.otpVerifications) {
        if (this.matchWhere(o, where)) {
          Object.assign(o, data);
          count++;
        }
      }
      return { count };
    }
  };

  auditLog = {
    create: async ({ data }: { data: RowInput }): Promise<Row> => {
      const rec: Row = { id: randomUUID(), createdAt: new Date(), ...data };
      this.auditLogs.push(rec);
      return rec;
    },
    findMany: async ({
      where,
      orderBy,
      take
    }: {
      where?: Where;
      orderBy?: { createdAt?: 'asc' | 'desc' };
      take?: number;
    }) => {
      let rows = this.auditLogs.filter((l) => this.matchWhere(l, where));
      if (orderBy?.createdAt === 'desc') {
        rows.sort((a, b) => new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime());
      }
      if (typeof take === 'number') {
        rows = rows.slice(0, take);
      }
      return rows;
    }
  };
}
