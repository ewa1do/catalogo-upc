"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-gate";
import { DeleteProductDialog } from "@/components/delete-product-dialog";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DateTime,
  UpcCode,
} from "@/components/ui";
import { useProduct } from "@/lib/queries";

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuth();
  const product = useProduct(id);
  const isAdmin = user.role === "admin";
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <BackLink />

      {product.isPending && <DetailSkeleton />}

      {product.error && (
        <Alert
          tone="danger"
          requestId={product.error.requestId}
          action={
            // Un 4xx (no existe, id inválido) no cambia al repetirlo: solo se reintenta la red o un 5xx.
            isClientError(product.error.status) ? (
              <Link href="/products" className="text-action underline underline-offset-4">
                Volver a productos
              </Link>
            ) : (
              <Button variant="secondary" onClick={() => product.refetch()}>
                Reintentar
              </Button>
            )
          }
        >
          {product.error.message}
        </Alert>
      )}

      {product.data && (
        <>
          {/* El UPC es la identidad del producto: es el título y lo único llamativo de la pantalla. */}
          <div className="flex flex-col gap-2">
            <h1 className="text-[28px] leading-tight font-medium tracking-wider text-brand md:text-[32px]">
              <UpcCode code={product.data.upcCode} />
            </h1>
            <p className="text-lg">
              {product.data.upcDescription ?? (
                <span className="text-ink-muted">Sin descripción</span>
              )}
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={`/products/${product.data.id}/edit`} variant="secondary">
                Editar
              </ButtonLink>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Eliminar
              </Button>
            </div>
          )}

          {confirmDelete && (
            <DeleteProductDialog
              product={product.data}
              onClose={() => setConfirmDelete(false)}
            />
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-lg border border-line bg-surface p-5">
              <h2 className="mb-3 text-xl font-semibold leading-tight">Clasificación</h2>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
                <dt className="text-ink-muted">Categoría</dt>
                <dd>
                  <Badge>{product.data.categoryCode}</Badge>
                </dd>
                <dt className="text-ink-muted">Subcategoría</dt>
                <dd>
                  <Badge>{product.data.subCategoryCode}</Badge>
                </dd>
              </dl>
            </section>

            <section className="rounded-lg border border-line bg-surface p-5">
              <h2 className="mb-3 text-xl font-semibold leading-tight">Registro</h2>
              <dl className="grid gap-y-3">
                <div>
                  <dt className="text-ink-muted">Alta</dt>
                  <dd>
                    <DateTime iso={product.data.dateAdded} /> por {product.data.addedBy}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Última modificación</dt>
                  <dd>
                    <DateTime iso={product.data.updatedDate} />
                    {product.data.modifiedBy && ` por ${product.data.modifiedBy}`}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function isClientError(status: number): boolean {
  return status >= 400 && status < 500;
}

function BackLink() {
  return (
    <Link
      href="/products"
      className="self-start rounded text-action underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      ← Productos
    </Link>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando producto" className="flex flex-col gap-3">
      <span className="h-8 w-64 rounded bg-line" />
      <span className="h-5 w-80 max-w-full rounded bg-line" />
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <span className="h-28 rounded-lg bg-line" />
        <span className="h-28 rounded-lg bg-line" />
      </div>
    </div>
  );
}
