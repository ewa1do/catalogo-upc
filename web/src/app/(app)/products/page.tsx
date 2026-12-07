"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ListControls } from "@/components/list-controls";
import { Pagination } from "@/components/pagination";
import { ProductList, ProductListSkeleton } from "@/components/product-list";
import { useAuth } from "@/components/auth-gate";
import { Alert, Button, ButtonLink, inputClass } from "@/components/ui";
import {
  type ProductListParams,
  parseListParams,
  toUrlQuery,
} from "@/lib/list-params";
import { useProducts } from "@/lib/queries";

// Después de crear, editar o eliminar se llega con ?aviso=… (SPEC 04, "Aviso de confirmación").
const NOTICES: Record<string, string> = {
  creado: "Producto creado.",
  editado: "Cambios guardados.",
  eliminado: "Producto eliminado.",
};

// Muestra el aviso y quita solo ese parámetro de la URL: recargar la página no lo repite, y la página, el orden
// y la búsqueda se conservan. Devuelve también el setter: al eliminar desde el listado, el aviso se muestra sin
// navegar (ver DeleteProductDialog).
function useNotice() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const aviso = searchParams.get("aviso");
  const [notice, setNotice] = useState<string | null>(null);

  // El texto se guarda en el estado porque el parámetro desaparece de la URL enseguida.
  const incoming = (aviso && NOTICES[aviso]) || null;
  if (incoming && incoming !== notice) {
    setNotice(incoming);
  }

  useEffect(() => {
    if (aviso) {
      const rest = new URLSearchParams(searchParams);
      rest.delete("aviso");
      const query = rest.toString();
      router.replace(query ? `/products?${query}` : "/products", { scroll: false });
    }
  }, [aviso, searchParams, router]);

  // Next oculta el listado con Activity al navegar a otra pantalla: al volver, el aviso ya no se ve.
  useLayoutEffect(() => () => setNotice(null), []);

  return [notice, setNotice] as const;
}

// Los parámetros del listado salen de la URL, y cambiarlos es navegar. replace y no push: cada letra de la
// búsqueda o cada cambio de página no deja una entrada en el historial, y "atrás" vuelve a la pantalla anterior.
function useListParams() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Memo sobre searchParams, que solo cambia cuando cambia la URL: así params es estable entre renders.
  const params = useMemo(() => parseListParams(searchParams), [searchParams]);
  const setParams = useCallback(
    (next: ProductListParams) =>
      router.replace(`/products${toUrlQuery(next)}`, { scroll: false }),
    [router],
  );
  return [params, setParams] as const;
}

// El campo "Buscar" tiene estado propio para escribir sin esperar a la API. 300 ms después de la última tecla
// escribe q en la URL y vuelve a la página 1: así no hay una petición por cada letra.
function useSearch(
  params: ProductListParams,
  setParams: (next: ProductListParams) => void,
) {
  const [search, setSearch] = useState(params.q);

  // Si q cambia desde fuera (atrás, "Limpiar búsqueda"), el campo lo sigue.
  const [syncedQ, setSyncedQ] = useState(params.q);
  if (params.q !== syncedQ) {
    setSyncedQ(params.q);
    setSearch(params.q);
  }

  useEffect(() => {
    const q = search.trim();
    if (q === params.q) {
      return;
    }
    const timer = setTimeout(() => setParams({ ...params, q, page: 1 }), 300);
    return () => clearTimeout(timer);
  }, [search, params, setParams]);

  return [search, setSearch] as const;
}

// "Mostrando 21–40 de 112 productos". Con "Todos" o sin resultados, solo el total.
function countLabel(params: ProductListParams, total: number, shown: number): string {
  const products = total === 1 ? "producto" : "productos";
  if (params.limit === "all" || shown === 0) {
    return `${total} ${products}`;
  }
  const from = (params.page - 1) * params.limit + 1;
  const to = from + shown - 1;
  const range = from === to ? `${from}` : `${from}–${to}`;
  return `Mostrando ${range} de ${total} ${products}`;
}

export default function ProductsPage() {
  const [params, setParams] = useListParams();
  const [search, setSearch] = useSearch(params, setParams);
  const products = useProducts(params);
  const [notice, setNotice] = useNotice();
  const isAdmin = useAuth().role === "admin";
  const listTopRef = useRef<HTMLDivElement>(null);

  const items = products.data?.items ?? [];
  const total = products.data?.total ?? 0;
  const pageCount =
    params.limit === "all" ? 1 : Math.max(1, Math.ceil(total / params.limit));
  const isEmptyCatalog = products.data !== undefined && total === 0 && !params.q;
  // Solo con datos de estos parámetros, no con los de la página anterior que muestra keepPreviousData.
  const isOutOfRange =
    products.data !== undefined && !products.isPlaceholderData && params.page > pageCount;

  // La página pedida ya no existe (por ejemplo, al borrar el único producto de la última página, o con
  // ?page=99 en la URL): se reemplaza por la última página válida.
  useEffect(() => {
    if (isOutOfRange) {
      setParams({ ...params, page: pageCount });
    }
  }, [isOutOfRange, params, pageCount, setParams]);

  function changePage(page: number) {
    setParams({ ...params, page });
    listTopRef.current?.scrollIntoView({ block: "start" });
  }

  function clearSearch() {
    setSearch("");
    setParams({ ...params, q: "", page: 1 });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold leading-tight text-brand md:text-3xl">
            Productos
          </h1>
          <p aria-live="polite" className="min-h-5 text-sm text-ink-muted">
            {/* Con keepPreviousData, los datos en pantalla todavía son los de los parámetros anteriores: el
                contador espera a los nuevos para no anunciar un rango que no es el que se ve. */}
            {products.isPlaceholderData
              ? "Cargando productos…"
              : products.data && !isOutOfRange && countLabel(params, total, items.length)}
          </p>
        </div>
        {isAdmin && (
          <ButtonLink href="/products/new" className="w-full md:w-auto">
            Nuevo producto
          </ButtonLink>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}

      {(products.isPending || isOutOfRange) && <ProductListSkeleton />}

      {products.error && (
        <Alert
          tone="danger"
          requestId={products.error.requestId}
          action={
            <Button variant="secondary" onClick={() => products.refetch()}>
              Reintentar
            </Button>
          }
        >
          {products.error.message}
        </Alert>
      )}

      {isEmptyCatalog && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-6">
          <p>El catálogo no tiene productos.</p>
          {isAdmin && <ButtonLink href="/products/new">Nuevo producto</ButtonLink>}
        </div>
      )}

      {products.data && !isEmptyCatalog && !isOutOfRange && (
        <>
          <div
            ref={listTopRef}
            className="flex scroll-mt-4 flex-col gap-3 md:flex-row md:items-end md:justify-between"
          >
            <div className="flex flex-col gap-1.5 md:w-full md:max-w-md">
              <label htmlFor="search" className="font-medium">
                Buscar
              </label>
              <input
                id="search"
                type="search"
                placeholder="UPC o descripción"
                autoComplete="off"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className={inputClass}
              />
            </div>
            <ListControls params={params} onChange={setParams} />
          </div>

          {items.length > 0 ? (
            // Mientras llega la página siguiente se ve la actual, atenuada.
            <div
              aria-busy={products.isPlaceholderData}
              className={`flex flex-col gap-4 transition-opacity ${products.isPlaceholderData ? "opacity-60" : ""}`}
            >
              <ProductList
                products={items}
                onDeleted={() => setNotice(NOTICES.eliminado)}
              />
              <Pagination page={params.page} pageCount={pageCount} onChange={changePage} />
            </div>
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-6">
              <p>Ningún producto coincide con «{params.q}».</p>
              <Button variant="secondary" onClick={clearSearch}>
                Limpiar búsqueda
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
