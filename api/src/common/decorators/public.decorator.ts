import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

// Marca una ruta como pública. Los guards son globales: sin este decorador, la ruta exige token.
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
