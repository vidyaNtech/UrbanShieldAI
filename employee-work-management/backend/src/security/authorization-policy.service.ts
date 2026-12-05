import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../common/types/auth.types';

/**
 * Central backend & database-query authorization policy service.
 * Ensures UI checks are never the sole gate: every database query filter
 * and privileged mutation enforces strict RBAC + IDOR scoping.
 */
@Injectable()
export class AuthorizationPolicyService {
  hasRole(user: AuthenticatedUser, role: 'SUPER_ADMIN' | 'DEPARTMENT_MANAGER' | 'EMPLOYEE'): boolean {
    return user.roles.includes(role);
  }

  isSuperAdmin(user: AuthenticatedUser): boolean {
    return this.hasRole(user, 'SUPER_ADMIN');
  }

  isDepartmentManager(user: AuthenticatedUser): boolean {
    return this.hasRole(user, 'DEPARTMENT_MANAGER') && !this.isSuperAdmin(user);
  }

  private getAllowedDepartmentIds(user: AuthenticatedUser): string[] {
    const ids = new Set<string>(user.managedDepartmentIds || []);
    if (user.departmentId) {
      ids.add(user.departmentId);
    }
    return Array.from(ids);
  }

  /**
   * Only the Super Admin can create, assign, reassign tasks,
   * manage departments/employees, or approve/reject work submissions.
   */
  assertSuperAdminOnly(user: AuthenticatedUser, capability: string): void {
    if (!this.isSuperAdmin(user)) {
      throw new ForbiddenException(`Only Super Admin is authorized to ${capability}.`);
    }
  }

  assertCanManageDepartmentsAndEmployees(user: AuthenticatedUser): void {
    this.assertSuperAdminOnly(user, 'manage departments and employees');
  }

  assertCanCreateOrAssignTask(user: AuthenticatedUser): void {
    this.assertSuperAdminOnly(user, 'create or assign tasks');
  }

  assertCanApproveOrRejectSubmission(user: AuthenticatedUser): void {
    this.assertSuperAdminOnly(user, 'approve or reject task submissions');
  }

  /**
   * Database WHERE filter for querying employee profiles.
   */
  buildEmployeeScopeWhere(user: AuthenticatedUser): Record<string, unknown> {
    if (this.isSuperAdmin(user)) {
      return { organizationId: user.organizationId };
    }
    if (this.isDepartmentManager(user)) {
      const deptIds = this.getAllowedDepartmentIds(user);
      if (deptIds.length === 0) {
        throw new ForbiddenException('Department manager has no assigned department scope.');
      }
      return {
        organizationId: user.organizationId,
        departmentId: { in: deptIds }
      };
    }
    return {
      organizationId: user.organizationId,
      userId: user.userId
    };
  }

  /**
   * Database WHERE filter for querying tasks.
   */
  buildTaskScopeWhere(user: AuthenticatedUser): Record<string, unknown> {
    if (this.isSuperAdmin(user)) {
      return { organizationId: user.organizationId };
    }
    if (this.isDepartmentManager(user)) {
      const deptIds = this.getAllowedDepartmentIds(user);
      if (deptIds.length === 0) {
        throw new ForbiddenException('Department manager has no assigned department scope.');
      }
      return {
        organizationId: user.organizationId,
        departmentId: { in: deptIds }
      };
    }
    return {
      organizationId: user.organizationId,
      assignments: {
        some: {
          assigneeUserId: user.userId,
          isActive: true
        }
      }
    };
  }

  /**
   * Database WHERE filter for querying attendance records.
   */
  buildAttendanceScopeWhere(user: AuthenticatedUser): Record<string, unknown> {
    if (this.isSuperAdmin(user)) {
      return { organizationId: user.organizationId };
    }
    if (this.isDepartmentManager(user)) {
      const deptIds = this.getAllowedDepartmentIds(user);
      if (deptIds.length === 0) {
        throw new ForbiddenException('Department manager has no assigned department scope.');
      }
      return {
        organizationId: user.organizationId,
        user: {
          employeeProfile: {
            departmentId: { in: deptIds }
          }
        }
      };
    }
    return {
      organizationId: user.organizationId,
      userId: user.userId
    };
  }

  /**
   * Database WHERE filter for querying authorized conversations.
   */
  buildConversationScopeWhere(user: AuthenticatedUser): Record<string, unknown> {
    if (this.isSuperAdmin(user)) {
      return { organizationId: user.organizationId };
    }
    return {
      organizationId: user.organizationId,
      members: {
        some: {
          userId: user.userId
        }
      }
    };
  }

  /**
   * Explicit IDOR guard when fetching a target user's records (tasks, files, attendance).
   */
  assertCanViewEmployeeData(
    actor: AuthenticatedUser,
    targetUserId: string,
    targetDepartmentId?: string | null
  ): void {
    if (this.isSuperAdmin(actor)) return;
    if (actor.userId === targetUserId) return;

    if (this.isDepartmentManager(actor)) {
      const allowedDepts = this.getAllowedDepartmentIds(actor);
      if (targetDepartmentId && allowedDepts.includes(targetDepartmentId)) {
        return;
      }
      throw new ForbiddenException('Department managers cannot access employees outside their department.');
    }

    throw new ForbiddenException('Employees are not permitted to access another employee’s resources.');
  }
}
