"use client";

import { useState } from "react";
import { ProductList, ProductListSkeleton } from "@/components/product-list";
import { Alert, Button, inputClass } from "@/components/ui";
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

export default function ProductsPage() {
  const products = useProducts();
  const [search, setSearch] = useState("");

  const all = products.data ?? [];
  const visible = filterProducts(all, search);
  const isFiltering = normalizeText(search) !== "";

  return (
    <div className="flex flex-col gap-6">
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
        <p className="rounded-lg border border-line bg-surface p-6">
          El catálogo no tiene productos.
        </p>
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
