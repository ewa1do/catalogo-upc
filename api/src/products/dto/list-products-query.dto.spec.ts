// @Type lee los metadatos de TypeScript. En la app los carga Nest, aquí hay que cargarlos a mano.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListProductsQueryDto } from './list-products-query.dto';

// Query de GET /products (SPEC 06). Igual que la prueba de ProductInputDto: primero plainToInstance (corre
// @Transform y @Type) y después validate. Los valores llegan como texto, como en una query real.
const toDto = (query: Record<string, unknown>) =>
  plainToInstance(ListProductsQueryDto, query);

// Los mensajes de error de una query, parámetro por parámetro.
async function errorsOf(
  query: Record<string, unknown>,
): Promise<Record<string, string[]>> {
  const errors = await validate(toDto(query));
  return Object.fromEntries(
    errors.map((e) => [e.property, Object.values(e.constraints ?? {})]),
  );
}

describe('ListProductsQueryDto', () => {
  it('una query vacía es válida', async () => {
    expect(await errorsOf({})).toEqual({});
  });

  it('una query completa es válida', async () => {
    expect(
      await errorsOf({
        sort: 'description_asc',
        q: 'leche',
        page: '2',
        limit: '20',
      }),
    ).toEqual({});
  });

  it.each([
    ['limit', '37', 'limit debe ser 10, 20, 50 o 100. Para ver todos, omítelo'],
    [
      'sort',
      'price',
      'sort debe ser uno de: updated_desc, updated_asc, description_asc, description_desc',
    ],
    ['page', '0', 'page debe ser un entero mayor o igual a 1'],
    ['page', 'abc', 'page debe ser un entero mayor o igual a 1'],
    ['page', '1.5', 'page debe ser un entero mayor o igual a 1'],
  ])('%s=%s da su mensaje', async (param, value, message) => {
    const errors = await errorsOf({ [param]: value });

    expect(Object.keys(errors)).toEqual([param]);
    expect(errors[param]).toContain(message);
  });

  it('limit y page llegan como número', async () => {
    const dto = toDto({ limit: '20', page: '2' });

    expect(dto.limit).toBe(20);
    expect(dto.page).toBe(2);
    expect(await validate(dto)).toEqual([]);
  });

  it('rechaza q de 101 caracteres', async () => {
    const errors = await errorsOf({ q: 'a'.repeat(101) });

    expect(errors.q).toEqual(['q admite hasta 100 caracteres']);
  });

  it('acepta q de 100 caracteres', async () => {
    expect(await errorsOf({ q: 'a'.repeat(100) })).toEqual({});
  });

  it('le quita los espacios a q', async () => {
    const dto = toDto({ q: '  leche ' });

    expect(dto.q).toBe('leche');
    expect(await validate(dto)).toEqual([]);
  });
});
