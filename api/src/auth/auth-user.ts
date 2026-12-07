import { UserRole } from '../users/user-role.enum';

// Lo que se firma dentro del token. `sub` (subject) es el nombre estándar de JWT para el id del usuario.
export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
}

// Lo que JwtAuthGuard deja en request.user y lo que devuelve @CurrentUser().
export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
}
