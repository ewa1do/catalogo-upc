import { Transform, TransformFnParams } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

// Recorta antes de validar: un username de solo espacios da 400 "obligatorio" y no un 401. Solo toca strings;
// otro tipo lo rechaza @IsString.
const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

// class-validator evalúa los decoradores de abajo hacia arriba: así los mensajes salen en orden de lectura.
export class LoginDto {
  // Lleva el email. Conserva el nombre del parámetro del PDF.
  // Los máximos evitan que alguien mande a bcrypt un string de megabytes.
  @Transform(trim)
  @MaxLength(255, { message: 'username admite como máximo 255 caracteres' })
  @IsString({ message: 'username debe ser un texto' })
  @IsNotEmpty({ message: 'username es obligatorio' })
  username: string;

  // La contraseña no se recorta: un espacio puede ser parte de ella.
  @MaxLength(128, { message: 'password admite como máximo 128 caracteres' })
  @IsString({ message: 'password debe ser un texto' })
  @IsNotEmpty({ message: 'password es obligatorio' })
  password: string;
}
