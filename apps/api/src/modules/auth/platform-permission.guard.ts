import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedRequest } from './access-token.guard';
import { PLATFORM_PERMISSIONS_KEY } from './platform-permissions.decorator';
import { roleHasPermission, type PlatformPermission } from './platform-permissions';

@Injectable()
export class PlatformPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const required = this.reflector.getAllAndOverride<PlatformPermission[]>(PLATFORM_PERMISSIONS_KEY, [
      context.getHandler(), context.getClass(),
    ]);
    if (!required?.length) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const role = request.user?.platformRole;
    if (!required.every((permission) => roleHasPermission(role, permission))) {
      throw new ForbiddenException('Your platform role does not have permission to access this resource.');
    }
    return true;
  }
}
