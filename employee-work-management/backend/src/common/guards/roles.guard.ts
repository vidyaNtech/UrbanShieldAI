import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/auth.decorators';
import type { AuthenticatedUser, RoleCodeType } from '../types/auth.types';
import { AuditService } from '../../audit/audit.service';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<RoleCodeType[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass()
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      ip?: string;
      method?: string;
      originalUrl?: string;
      headers?: Record<string, string | undefined>;
    }>();

    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Authentication required.');
    }

    const hasRequiredRole = requiredRoles.some((role) => user.roles.includes(role));
    if (!hasRequiredRole) {
      await this.auditService.log({
        organizationId: user.organizationId,
        branchId: user.branchId,
        actorUserId: user.userId,
        action: 'RBAC_ACCESS_DENIED',
        resourceType: 'endpoint',
        resourceId: `${request.method || 'UNKNOWN'} ${request.originalUrl || ''}`.trim(),
        outcome: 'DENIED',
        ipAddress: request.ip ?? null,
        userAgent: request.headers?.['user-agent'] ?? null,
        metadata: {
          requiredRoles,
          userRoles: user.roles
        }
      });
      throw new ForbiddenException('Insufficient permissions for this action.');
    }

    return true;
  }
}
