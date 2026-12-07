import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

export const INVALID_ID = 'El id debe ser un número entero positivo';

// Máximo de una columna integer de PostgreSQL. Un id mayor haría fallar la consulta y terminaría en un 500.
const MAX_ID = 2_147_483_647;

// Convierte el :id de la URL a número. "abc", "0", "-1", "1.5" o "1e3" son peticiones mal formadas: 400.
// Un id bien formado que no existe es otra cosa: lo responde el servicio con un 404.
@Injectable()
export class ParseIdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    const id = /^[0-9]+$/.test(value) ? Number(value) : NaN;
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID) {
      throw new BadRequestException(INVALID_ID);
    }
    return id;
  }
}
