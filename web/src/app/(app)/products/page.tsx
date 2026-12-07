"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { ProductList, ProductListSkeleton } from "@/components/product-list";
import { useAuth } from "@/components/auth-gate";
import { Alert, Button, ButtonLink, inputClass } from "@/components/ui";
import { normalizeText } from "@/lib/format";
import { useProducts } from "@/lib/queries";
import type { Product } from "@/lib/types";

// Filtro en memoria por UPC o descripción: el listado ya está descargado y la API no filtra (SPEC 03).
function filterProducts(products: Product[], search: string): Product[] {
  const query = normalizeText(search);
  if (!query) {
    return products;
  }
  return products.filter(
    (product) =>
      product.upcCode.includes(query) ||
      normalizeText(product.upcDescription ?? "").includes(query),
  );
}

// Después de crear, editar o eliminar se llega con ?aviso=… (SPEC 04, "Aviso de confirmación").
const NOTICES: Record<string, string> = {
  creado: "Producto creado.",
  editado: "Cambios guardados.",
  eliminado: "Producto eliminado.",
};

// Muestra el aviso y limpia el parámetro de la URL: recargar la página no lo repite.
function useNotice(): string | null {
  const router = useRouter();
  const aviso = useSearchParams().get("aviso");
  const [notice, setNotice] = useState<string | null>(null);

  // El texto se guarda en el estado porque el parámetro desaparece de la URL enseguida.
  const incoming = (aviso && NOTICES[aviso]) || null;
  if (incoming && incoming !== notice) {
    setNotice(incoming);
  }

  useEffect(() => {
    if (aviso) {
      router.replace("/products", { scroll: false });
    }
  }, [aviso, router]);

  // Next oculta el listado con Activity al navegar a otra pantalla: al volver, el aviso ya no se ve.
  useLayoutEffect(() => () => setNotice(null), []);

  return notice;
}

export default function ProductsPage() {
  const products = useProducts();
  const [search, setSearch] = useState("");
  const notice = useNotice();
  const isAdmin = useAuth().role === "admin";

  const all = products.data ?? [];
  const visible = filterProducts(all, search);
  const isFiltering = normalizeText(search) !== "";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold leading-tight text-brand md:text-3xl">
            Productos
          </h1>
          <p aria-live="polite" className="min-h-5 text-sm text-ink-muted">
            {products.data &&
              (isFiltering
                ? `${visible.length} de ${all.length} productos`
                : `${all.length} productos`)}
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

      {products.data?.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-6">
          <p>El catálogo no tiene productos.</p>
          {isAdmin && <ButtonLink href="/products/new">Nuevo producto</ButtonLink>}
        </div>
      )}

      {all.length > 0 && (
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

          {visible.length > 0 ? (
            <ProductList products={visible} />
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-6">
              <p>Ningún producto coincide con «{search.trim()}».</p>
              <Button variant="secondary" onClick={() => setSearch("")}>
                Limpiar búsqueda
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
