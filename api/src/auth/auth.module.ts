import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';

@Module({
  imports: [
    UsersModule,
    // Límite de intentos de login: 5 por minuto por IP. Solo lo usa POST /auth/login (con @UseGuards):
    // no es global, así el CRUD nunca responde 429. El contador vive en memoria y se borra al reiniciar la API.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 5 }],
      errorMessage: 'Demasiados intentos de inicio de sesión, espera un minuto',
    }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // El secreto sale solo del .env de la API, nunca de la petición (decisión 1: X-Jwt-Secret se ignora).
        // Con un secreto vacío cualquiera podría firmar tokens válidos: mejor que la API no arranque.
        const secret = config.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error(
            'Falta JWT_SECRET en el .env de la API: sin él no se pueden firmar ni verificar tokens',
          );
        }
        return {
          secret,
          // HS256 fijo al firmar y al verificar: un token con otro algoritmo (como "none") se rechaza.
          signOptions: {
            algorithm: 'HS256',
            // El tipo de @nestjs/jwt solo acepta strings como "8h"; el .env se lee como string cualquiera.
            expiresIn: config.get<string>(
              'JWT_EXPIRES_IN',
              '8h',
            ) as JwtSignOptions['expiresIn'],
          },
          verifyOptions: { algorithms: ['HS256'] },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    // Guards globales, en este orden: primero quién eres (token) y después qué puedes hacer (rol).
    // Si a un endpoint nuevo se le olvida un decorador, queda cerrado y no abierto.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
