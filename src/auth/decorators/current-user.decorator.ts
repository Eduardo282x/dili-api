import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthenticatedRequest,
  AuthPrincipal,
  AuthUser,
  SessionInfo,
} from '../auth.types';

function getPrincipal(context: ExecutionContext): AuthPrincipal {
  const principal = context
    .switchToHttp()
    .getRequest<AuthenticatedRequest>().auth;

  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }

  return principal;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    getPrincipal(context).user,
);

export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionInfo =>
    getPrincipal(context).session,
);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthPrincipal =>
    getPrincipal(context),
);
