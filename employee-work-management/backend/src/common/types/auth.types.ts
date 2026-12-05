export type RoleCodeType = 'SUPER_ADMIN' | 'DEPARTMENT_MANAGER' | 'EMPLOYEE';

export interface AuthenticatedUser {
  userId: string;
  organizationId: string;
  branchId: string | null;
  departmentId: string | null;
  managedDepartmentIds: string[];
  mobileNumber: string;
  fullName: string;
  email: string | null;
  preferredLanguage: string;
  roles: RoleCodeType[];
  sessionId: string;
}

export interface JwtAccessPayload {
  sub: string;
  orgId: string;
  sid: string;
  roles: RoleCodeType[];
  iat?: number;
  exp?: number;
}
