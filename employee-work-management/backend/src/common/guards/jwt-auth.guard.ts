import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser, JwtAccessPayload, RoleCodeType } from '../types/auth.types';
import { loadAppConfig } from '../../config/env.config';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly config = loadAppConfig();

  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AuthenticatedUser;
    }>();

    const authHeader = request.headers.authorization || request.headers.Authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or malformed Authorization header.');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Access token is empty.');
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.config.jwtAccessSecret
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    if (!payload?.sub || !payload?.sid) {
      throw new UnauthorizedException('Invalid token claims.');
    }

    // Verify active session exists and has not been revoked
    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid }
    });
    if (!session || session.userId !== payload.sub || session.revokedAt !== null || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Session has been revoked or expired.');
    }

    // Verify user account exists and is currently ACTIVE (suspended/inactive users blocked immediately)
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        userRoles: { include: { role: true } },
        employeeProfile: true,
        managedDepartments: { where: { isActive: true }, select: { id: true } }
      }
    });

    if (!user) {
      throw new UnauthorizedException('Account does not exist.');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException(`Account is ${user.status.toLowerCase()}. Access denied.`);
    }

    const roles = user.userRoles.map((ur) => ur.role.code as RoleCodeType);
    const managedDepartmentIds = user.managedDepartments.map((d) => d.id);

    request.user = {
      userId: user.id,
      organizationId: user.organizationId,
      branchId: user.branchId,
      departmentId: user.employeeProfile?.departmentId ?? managedDepartmentIds[0] ?? null,
      managedDepartmentIds,
      mobileNumber: user.mobileNumber,
      fullName: user.fullName,
      email: user.email,
      preferredLanguage: user.preferredLanguage,
      roles,
      sessionId: session.id
    };

    return true;
  }
}
