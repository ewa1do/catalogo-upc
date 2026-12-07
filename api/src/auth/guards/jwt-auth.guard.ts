import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { AuthUser, JwtPayload } from '../auth-user';

export const NOT_AUTHENTICATED = 'No autenticado';
export const SESSION_EXPIRED = 'La sesión expiró, inicia sesión de nuevo';

// Guard global: toda ruta exige un token válido, salvo las marcadas con @Public().
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException(NOT_AUTHENTICATED);
    }

    try {
      // Verifica firma, algoritmo (solo HS256) y expiración con el JWT_SECRET de la API.
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      request.user = {
        id: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      return true;
    } catch (error) {
      // El Front usa este mensaje para decir "tu sesión expiró". A un atacante no le sirve de nada.
      if (error instanceof TokenExpiredError) {
        throw new UnauthorizedException(SESSION_EXPIRED);
      }
      throw new UnauthorizedException(NOT_AUTHENTICATED);
    }
  }
}
