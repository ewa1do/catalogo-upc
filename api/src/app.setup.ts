import { INestApplication, ValidationPipe } from '@nestjs/common';

// Configuración que comparten main.ts y las pruebas e2e, para que las pruebas usen la misma app que se ejecuta.
export function configureApp(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // quita del body lo que el DTO no declara...
      forbidNonWhitelisted: true, // ...y en vez de quitarlo en silencio, responde 400
      transform: true,
    }),
  );
  // Como lista y no como string: así el paquete cors compara el Origin de la petición y, si no coincide,
  // no manda Access-Control-Allow-Origin. Con un string lo mandaría siempre, venga de donde venga.
  app.enableCors({
    origin: [process.env.CORS_ORIGIN ?? 'http://localhost:3001'],
  });
}
