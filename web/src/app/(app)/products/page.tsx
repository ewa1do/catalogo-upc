"use client";

import { ProductList, ProductListSkeleton } from "@/components/product-list";
import { Alert, Button } from "@/components/ui";
import { useProducts } from "@/lib/queries";

export default function ProductsPage() {
  const products = useProducts();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold leading-tight text-brand md:text-3xl">
          Productos
        </h1>
        {products.data && (
          <p className="text-sm text-ink-muted">
            {products.data.length} productos
          </p>
        )}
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

      {products.data && products.data.length > 0 && (
        <ProductList products={products.data} />
      )}
    </div>
  );
}
