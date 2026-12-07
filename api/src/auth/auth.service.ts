import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { AuthUser, JwtPayload } from './auth-user';

// Mismo mensaje para usuario inexistente y para clave incorrecta: no revela qué emails existen (decisión 3).
export const INVALID_CREDENTIALS = 'Usuario o contraseña incorrectos';

// Hash bcrypt de una contraseña que nadie usa, con costo 10 como los del seed (SPEC 01). Si el usuario no
// existe se compara contra este hash: la respuesta tarda lo mismo que con una clave incorrecta, y el tiempo
// tampoco revela qué emails existen. Si el seed cambia de costo, este hash se regenera con el mismo costo.
const DUMMY_HASH =
  '$2b$10$FMF92nIPKJGUrZe8He2AIuLawIpoDBhIHdYS.toGtcigpp2GNAdQa';

export interface LoginResponse {
  accessToken: string;
  expiresIn: string;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(username: string, password: string): Promise<LoginResponse> {
    // Un espacio o una mayúscula al escribir el email no deben dar 401. La contraseña no se toca.
    const email = username.trim().toLowerCase();
    const user = await this.usersService.findByEmail(email);

    // bcrypt.compare se ejecuta siempre, exista o no el usuario.
    const passwordMatches = await compare(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    // Solo id, email y rol: el hash nunca entra en el token.
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    return {
      accessToken: await this.jwtService.signAsync(payload),
      expiresIn: this.config.get<string>('JWT_EXPIRES_IN', '8h'),
      user: { id: user.id, email: user.email, role: user.role },
    };
  }
}
