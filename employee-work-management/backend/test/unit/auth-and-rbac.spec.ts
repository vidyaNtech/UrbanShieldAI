import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../src/common/types/auth.types';
import { AuthorizationPolicyService } from '../../src/security/authorization-policy.service';

describe('AuthorizationPolicyService (Backend RBAC & Query Scoping)', () => {
  const policy = new AuthorizationPolicyService();

  const superAdmin: AuthenticatedUser = {
    userId: 'user-admin',
    organizationId: 'org-1',
    branchId: 'branch-1',
    departmentId: null,
    managedDepartmentIds: [],
    mobileNumber: '+919000000001',
    fullName: 'Super Admin',
    email: 'admin@example.invalid',
    preferredLanguage: 'en',
    roles: ['SUPER_ADMIN'],
    sessionId: 'sess-admin'
  };

  const deptManager: AuthenticatedUser = {
    userId: 'user-mgr',
    organizationId: 'org-1',
    branchId: 'branch-1',
    departmentId: 'dept-ops',
    managedDepartmentIds: ['dept-ops'],
    mobileNumber: '+919000000002',
    fullName: 'Ops Manager',
    email: 'mgr@example.invalid',
    preferredLanguage: 'en',
    roles: ['DEPARTMENT_MANAGER'],
    sessionId: 'sess-mgr'
  };

  const employeeA: AuthenticatedUser = {
    userId: 'user-emp-a',
    organizationId: 'org-1',
    branchId: 'branch-1',
    departmentId: 'dept-ops',
    managedDepartmentIds: [],
    mobileNumber: '+919000000003',
    fullName: 'Employee A',
    email: null,
    preferredLanguage: 'kn',
    roles: ['EMPLOYEE'],
    sessionId: 'sess-emp-a'
  };

  it('allows ONLY Super Admin to create/assign tasks, approve/reject submissions, and manage org/employees', () => {
    expect(() => policy.assertCanCreateOrAssignTask(superAdmin)).not.toThrow();
    expect(() => policy.assertCanApproveOrRejectSubmission(superAdmin)).not.toThrow();
    expect(() => policy.assertCanManageDepartmentsAndEmployees(superAdmin)).not.toThrow();

    expect(() => policy.assertCanCreateOrAssignTask(deptManager)).toThrow(ForbiddenException);
    expect(() => policy.assertCanApproveOrRejectSubmission(deptManager)).toThrow(ForbiddenException);
    expect(() => policy.assertCanManageDepartmentsAndEmployees(deptManager)).toThrow(ForbiddenException);

    expect(() => policy.assertCanCreateOrAssignTask(employeeA)).toThrow(ForbiddenException);
    expect(() => policy.assertCanApproveOrRejectSubmission(employeeA)).toThrow(ForbiddenException);
    expect(() => policy.assertCanManageDepartmentsAndEmployees(employeeA)).toThrow(ForbiddenException);
  });

  it('scopes employee/task/attendance database WHERE filters strictly per role', () => {
    expect(policy.buildTaskScopeWhere(superAdmin)).toEqual({ organizationId: 'org-1' });
    expect(policy.buildTaskScopeWhere(deptManager)).toEqual({
      organizationId: 'org-1',
      departmentId: { in: ['dept-ops'] }
    });
    expect(policy.buildTaskScopeWhere(employeeA)).toEqual({
      organizationId: 'org-1',
      assignments: { some: { assigneeUserId: 'user-emp-a', isActive: true } }
    });

    expect(policy.buildAttendanceScopeWhere(employeeA)).toEqual({
      organizationId: 'org-1',
      userId: 'user-emp-a'
    });
    expect(policy.buildConversationScopeWhere(employeeA)).toEqual({
      organizationId: 'org-1',
      members: { some: { userId: 'user-emp-a' } }
    });
  });

  it('prevents cross-employee IDOR and cross-department manager access', () => {
    // Employee A can view own data, blocked from Employee B even in same department
    expect(() => policy.assertCanViewEmployeeData(employeeA, 'user-emp-a', 'dept-ops')).not.toThrow();
    expect(() => policy.assertCanViewEmployeeData(employeeA, 'user-emp-b', 'dept-ops')).toThrow(ForbiddenException);

    // Dept Manager can view Employee A in dept-ops, blocked from dept-fin
    expect(() => policy.assertCanViewEmployeeData(deptManager, 'user-emp-a', 'dept-ops')).not.toThrow();
    expect(() => policy.assertCanViewEmployeeData(deptManager, 'user-emp-fin', 'dept-fin')).toThrow(ForbiddenException);
  });
});
