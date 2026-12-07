import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/user-role.enum';
import { UsersService } from '../users/users.service';
import { AuthService, INVALID_CREDENTIALS } from './auth.service';

// compare sigue siendo el real, pero envuelto en jest.fn para contar cuántas veces se llama.
jest.mock('bcryptjs', () => {
  const actual = jest.requireActual<typeof import('bcryptjs')>('bcryptjs');
  return {
    ...actual,
    compare: jest.fn((password: string, hash: string) =>
      actual.compare(password, hash),
    ),
  };
});

const SECRET = 'secreto-de-prueba';

describe('AuthService', () => {
  let service: AuthService;
  let jwt: JwtService;
  let admin: User;
  const findOneBy = jest.fn();

  beforeAll(async () => {
    admin = {
      id: 1,
      email: 'admin@prueba.local',
      // Costo 4 para que la prueba sea rápida; el seed usa 10.
      passwordHash: await bcrypt.hash('Admin123!', 4),
      role: UserRole.Admin,
    };
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    // Repositorio simulado: solo conoce al admin.
    findOneBy.mockImplementation(({ email }: { email: string }) =>
      Promise.resolve(email === admin.email ? admin : null),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        UsersService,
        { provide: getRepositoryToken(User), useValue: { findOneBy } },
        {
          provide: JwtService,
          useValue: new JwtService({
            secret: SECRET,
            signOptions: { algorithm: 'HS256', expiresIn: '8h' },
          }),
        },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_EXPIRES_IN: '8h' }),
        },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
    jwt = moduleRef.get(JwtService);
  });

  it('con credenciales correctas devuelve el token, la expiración y el usuario', async () => {
    const result = await service.login('admin@prueba.local', 'Admin123!');

    expect(result.expiresIn).toBe('8h');
    expect(result.user).toEqual({
      id: 1,
      email: 'admin@prueba.local',
      role: UserRole.Admin,
    });
    const payload = await jwt.verifyAsync<Record<string, unknown>>(
      result.accessToken,
    );
    expect(payload).toMatchObject({
      sub: 1,
      email: 'admin@prueba.local',
      role: 'admin',
    });
    expect((payload.exp as number) - (payload.iat as number)).toBe(8 * 3600);
  });

  it('el payload del token no lleva el hash ni la contraseña', async () => {
    const { accessToken } = await service.login(
      'admin@prueba.local',
      'Admin123!',
    );
    const payload = await jwt.verifyAsync<Record<string, unknown>>(accessToken);

    expect(Object.keys(payload).sort()).toEqual([
      'email',
      'exp',
      'iat',
      'role',
      'sub',
    ]);
    expect(JSON.stringify(payload)).not.toContain(admin.passwordHash);
    expect(JSON.stringify(payload)).not.toContain('Admin123!');
  });

  it('con una clave incorrecta responde 401 con el mensaje único', async () => {
    const error = await service
      .login('admin@prueba.local', 'otra-clave')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).message).toBe(INVALID_CREDENTIALS);
    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
  });

  it('con un usuario inexistente da el mismo mensaje y llama a bcrypt.compare una vez', async () => {
    const error = await service
      .login('nadie@prueba.local', 'Admin123!')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).message).toBe(INVALID_CREDENTIALS);
    // El compare corre contra el hash ficticio, así el tiempo de respuesta no delata al usuario.
    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
  });

  it('normaliza el username con trim y minúsculas antes de buscar', async () => {
    const result = await service.login('  ADMIN@Prueba.local ', 'Admin123!');

    expect(findOneBy).toHaveBeenCalledWith({ email: 'admin@prueba.local' });
    expect(result.user.email).toBe('admin@prueba.local');
  });

  it('no normaliza la contraseña', async () => {
    await expect(
      service.login('admin@prueba.local', ' Admin123! '),
    ).rejects.toThrow(INVALID_CREDENTIALS);
  });
});
