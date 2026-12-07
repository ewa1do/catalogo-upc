"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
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
// y la búsqueda se conservan.
function useNotice(): string | null {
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

  return notice;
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

export default function ProductsPage() {
  const [params, setParams] = useListParams();
  const [search, setSearch] = useSearch(params, setParams);
  const products = useProducts(params);
  const notice = useNotice();
  const isAdmin = useAuth().role === "admin";

  const items = products.data?.items ?? [];
  const total = products.data?.total ?? 0;
  const isEmptyCatalog = products.data !== undefined && total === 0 && !params.q;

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
            {products.data && `${total} productos`}
          </p>
        </div>
        {isAdmin && (
          <ButtonLink href="/products/new" className="w-full md:w-auto">
            Nuevo producto
          </ButtonLink>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}

      {products.isPending && <ProductListSkeleton />}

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

      {products.data && !isEmptyCatalog && (
        <>
          <div className="flex max-w-md flex-col gap-1.5">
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

          {items.length > 0 ? (
            <ProductList products={items} />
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
