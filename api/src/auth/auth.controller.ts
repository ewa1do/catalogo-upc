import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from './auth-user';
import { AuthService, LoginResponse } from './auth.service';
import { LoginDto } from './dto/login.dto';

export const LOGIN_WITH_GET =
  'El login se hace con POST /auth/login y las credenciales en el body (JSON), no en la URL. Ver README, "Supuestos y decisiones".';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ThrottlerGuard corre antes de validar las credenciales: cuenta también los logins correctos.
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  login(@Body() dto: LoginDto): Promise<LoginResponse> {
    return this.authService.login(dto.username, dto.password);
  }

  // El PDF pide login por GET con las credenciales en la query. No autentica: las credenciales en la URL
  // terminan en logs, historial y Referer (decisión 5). La query ni se lee.
  @Public()
  @Get('login')
  @Header('Allow', 'POST')
  loginWithGet(): never {
    // Mismo formato que los demás errores de Nest: statusCode, message y error.
    throw new HttpException(
      {
        statusCode: HttpStatus.METHOD_NOT_ALLOWED,
        message: LOGIN_WITH_GET,
        error: 'Method Not Allowed',
      },
      HttpStatus.METHOD_NOT_ALLOWED,
    );
  }

  // Devuelve el usuario del token. El Front lo usa para validar la sesión al cargar.
  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
