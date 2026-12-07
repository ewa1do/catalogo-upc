// Estado del listado en la URL de /products (SPEC 06): /products?page=2&limit=20&sort=description_asc&q=leche.
// En la URL sobrevive a recargar y a volver desde el detalle, y se puede compartir.

export const PRODUCT_SORTS = [
  "updated_desc",
  "updated_asc",
  "description_asc",
  "description_desc",
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

// "all" es no enviarle limit a la API.
export const PAGE_SIZES = [10, 20, 50, 100, "all"] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export interface ProductListParams {
  page: number;
  limit: PageSize;
  sort: ProductSort;
  q: string;
}

// Al entrar se ven 20, con la última modificación primero: lo recién creado o editado queda arriba.
export const DEFAULT_LIST_PARAMS: ProductListParams = {
  page: 1,
  limit: 20,
  sort: "updated_desc",
  q: "",
};

// Lo que hace falta de URLSearchParams: así acepta el de useSearchParams y uno armado a mano.
interface SearchParamsLike {
  get(name: string): string | null;
}

// Un valor inválido en la URL (limit=37, page=abc) usa el default, sin error: la URL la puede escribir cualquiera.
export function parseListParams(searchParams: SearchParamsLike): ProductListParams {
  const page = Number(searchParams.get("page"));
  const limit = searchParams.get("limit");
  const sort = searchParams.get("sort");
  return {
    page: Number.isInteger(page) && page >= 1 ? page : DEFAULT_LIST_PARAMS.page,
    limit:
      PAGE_SIZES.find((size) => String(size) === limit) ?? DEFAULT_LIST_PARAMS.limit,
    sort: PRODUCT_SORTS.find((value) => value === sort) ?? DEFAULT_LIST_PARAMS.sort,
    q: searchParams.get("q")?.trim() ?? DEFAULT_LIST_PARAMS.q,
  };
}

// Query de GET /products. El Front siempre manda sort. Con "Todos" no manda limit ni page, y q vacío no se manda.
export function toApiQuery(params: ProductListParams): string {
  const query = new URLSearchParams({ sort: params.sort });
  if (params.limit !== "all") {
    query.set("limit", String(params.limit));
    query.set("page", String(params.page));
  }
  if (params.q) {
    query.set("q", params.q);
  }
  return `?${query}`;
}

// Query de /products sin los valores que son default: /products a secas es el listado por defecto.
export function toUrlQuery(params: ProductListParams): string {
  const query = new URLSearchParams();
  if (params.page !== DEFAULT_LIST_PARAMS.page) {
    query.set("page", String(params.page));
  }
  if (params.limit !== DEFAULT_LIST_PARAMS.limit) {
    query.set("limit", String(params.limit));
  }
  if (params.sort !== DEFAULT_LIST_PARAMS.sort) {
    query.set("sort", params.sort);
  }
  if (params.q) {
    query.set("q", params.q);
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}
