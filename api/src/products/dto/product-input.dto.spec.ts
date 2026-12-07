import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProductInputDto } from './product-input.dto';

// Reglas de negocio del body de POST y PUT /products (HU-E1): campos obligatorios, formato del UPC y
// normalización. Se prueba el DTO solo, igual que lo usa el ValidationPipe: primero plainToInstance (corre los
// @Transform) y después validate.
const VALID = {
  upcCode: '778100434956',
  upcDescription: 'Agua mineral 600 ml',
  categoryCode: 'BEB',
  subCategoryCode: 'BEB-AGUA',
};

const toDto = (body: Record<string, unknown>) =>
  plainToInstance(ProductInputDto, body);

// Los mensajes de error de un body, campo por campo.
async function errorsOf(
  body: Record<string, unknown>,
): Promise<Record<string, string[]>> {
  const errors = await validate(toDto(body));
  return Object.fromEntries(
    errors.map((e) => [e.property, Object.values(e.constraints ?? {})]),
  );
}

describe('ProductInputDto', () => {
  it('un body válido no tiene errores', async () => {
    expect(await errorsOf(VALID)).toEqual({});
  });

  it.each(['upcCode', 'categoryCode', 'subCategoryCode'])(
    '%s es obligatorio',
    async (field) => {
      const body: Record<string, unknown> = { ...VALID };
      delete body[field];

      const errors = await errorsOf(body);

      expect(Object.keys(errors)).toEqual([field]);
      expect(errors[field]).toContain(`${field} es obligatorio`);
    },
  );

  it('upcDescription es opcional', async () => {
    const body: Record<string, unknown> = { ...VALID };
    delete body.upcDescription;

    expect(await errorsOf(body)).toEqual({});
  });

  it.each([
    ['11 dígitos', '10433218194'],
    ['13 dígitos', '7781004349561'],
    ['una letra', '32871O122691'],
  ])('rechaza un UPC con %s', async (_case, upcCode) => {
    const errors = await errorsOf({ ...VALID, upcCode });

    expect(errors.upcCode).toEqual([
      'upcCode debe tener exactamente 12 dígitos',
    ]);
  });

  it('conserva el cero a la izquierda del UPC y le quita los espacios', async () => {
    const dto = toDto({ ...VALID, upcCode: ' 010433218194 ' });

    expect(dto.upcCode).toBe('010433218194');
    expect(await validate(dto)).toEqual([]);
  });

  it('pasa los códigos a mayúsculas y les quita los espacios', () => {
    const dto = toDto({
      ...VALID,
      categoryCode: ' beb ',
      subCategoryCode: ' beb-agua ',
    });

    expect(dto.categoryCode).toBe('BEB');
    expect(dto.subCategoryCode).toBe('BEB-AGUA');
  });

  it('guarda una descripción de solo espacios como null', async () => {
    const dto = toDto({ ...VALID, upcDescription: '   ' });

    expect(dto.upcDescription).toBeNull();
    expect(await validate(dto)).toEqual([]);
  });

  it('un código de solo espacios cuenta como vacío', async () => {
    const errors = await errorsOf({ ...VALID, categoryCode: '   ' });

    expect(errors.categoryCode).toContain('categoryCode es obligatorio');
  });
});
