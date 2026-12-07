import { Transform, TransformFnParams } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// La normalización corre antes de validar, y solo sobre strings: cualquier otro tipo pasa tal cual y lo
// rechaza @IsString con un 400. Es la misma que aplica la carga del CSV.
const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimUpper = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

// Una descripción vacía o de solo espacios se guarda como null, igual que en la carga.
const trimOrNull = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() || null : value;

// Un solo body para crear (POST) y para editar (PUT): el PDF exige los tres códigos en los dos casos.
// No declara la auditoría ni el token: si llegan, el ValidationPipe responde 400 con la explicación.
// class-validator evalúa los decoradores de abajo hacia arriba: así los mensajes salen en orden de lectura.
export class ProductInputDto {
  // Texto de 12 dígitos: como número se perdería el cero a la izquierda. El dígito verificador no se valida,
  // igual que en la carga.
  @Transform(trim)
  @Matches(/^[0-9]{12}$/, {
    message: 'upcCode debe tener exactamente 12 dígitos',
  })
  @IsString({ message: 'upcCode debe ser un texto' })
  @IsNotEmpty({ message: 'upcCode es obligatorio' })
  upcCode: string;

  @Transform(trimOrNull)
  @MaxLength(500, { message: 'upcDescription admite hasta 500 caracteres' })
  @IsString({ message: 'upcDescription debe ser un texto' })
  @IsOptional()
  upcDescription?: string | null;

  @Transform(trimUpper)
  @MaxLength(10, { message: 'categoryCode admite hasta 10 caracteres' })
  @IsString({ message: 'categoryCode debe ser un texto' })
  @IsNotEmpty({ message: 'categoryCode es obligatorio' })
  categoryCode: string;

  @Transform(trimUpper)
  @MaxLength(20, { message: 'subCategoryCode admite hasta 20 caracteres' })
  @IsString({ message: 'subCategoryCode debe ser un texto' })
  @IsNotEmpty({ message: 'subCategoryCode es obligatorio' })
  subCategoryCode: string;
}
