import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from './auth-user';

@Controller('auth')
export class AuthController {
  // Devuelve el usuario del token. El Front lo usa para validar la sesión al cargar.
  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
