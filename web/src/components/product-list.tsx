"use client";

import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/types";
import { useAuth } from "./auth-gate";
import { DeleteProductDialog } from "./delete-product-dialog";
import { Badge, Button, DateTime, UpcCode, buttonClass } from "./ui";

// Tabla desde md y tarjetas en el móvil: en 360 px las seis columnas no caben sin scroll horizontal.
// "Ver" siempre. "Editar" y "Eliminar" solo para admin: el rol sale de /auth/me.
export function ProductList({
  products,
  onDeleted,
}: {
  products: Product[];
  onDeleted?: () => void;
}) {
  const isAdmin = useAuth().role === "admin";
  const [toDelete, setToDelete] = useState<Product | null>(null);

  const actions = (product: Product) => (
    <RowActions product={product} isAdmin={isAdmin} onDelete={setToDelete} />
  );

  return (
    <>
      <ul className="flex flex-col gap-3 md:hidden">
        {products.map((product) => (
          <li key={product.id}>
            <ProductCard product={product} actions={actions(product)} />
          </li>
        ))}
      </ul>

      <div className="relative hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
        <table className="w-full text-left">
          <thead className="border-b border-line text-sm text-ink-muted">
            <tr>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">Descripción</th>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">UPC</th>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">Categoría</th>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">Subcategoría</th>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">Alta</th>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">Modificación</th>
              <th scope="col" className="px-2 py-3 font-medium lg:px-4">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id} className="border-b border-line last:border-b-0">
                <td className="px-2 py-3 lg:px-4">
                  <Description text={product.upcDescription} />
                </td>
                <td className="px-2 py-3 whitespace-nowrap lg:px-4">
                  <UpcCode code={product.upcCode} />
                </td>
                <td className="px-2 py-3 lg:px-4">
                  <Badge>{product.categoryCode}</Badge>
                </td>
                <td className="px-2 py-3 lg:px-4">
                  <Badge>{product.subCategoryCode}</Badge>
                </td>
                <td className="px-2 py-3 text-sm text-ink-muted lg:px-4">
                  <DateTime iso={product.dateAdded} />
                </td>
                <td className="px-2 py-3 text-sm text-ink-muted lg:px-4">
                  <DateTime iso={product.updatedDate} />
                </td>
                <td className="px-2 py-1">
                  {/* Apiladas hasta lg: a 768 px las tres acciones en fila no caben. */}
                  <div className="flex flex-col items-end lg:flex-row lg:justify-end">
                    {actions(product)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {toDelete && (
        <DeleteProductDialog
          product={toDelete}
          onClose={() => setToDelete(null)}
          onDeleted={onDeleted}
        />
      )}
    </>
  );
}

function ProductCard({
  product,
  actions,
}: {
  product: Product;
  actions: React.ReactNode;
}) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
      <h2 className="font-medium">
        <Description text={product.upcDescription} />
      </h2>
      <UpcCode code={product.upcCode} />
      <div className="flex flex-wrap gap-2">
        <Badge>{product.categoryCode}</Badge>
        <Badge>{product.subCategoryCode}</Badge>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm text-ink-muted">
        <dt>Alta</dt>
        <dd>
          <DateTime iso={product.dateAdded} />
        </dd>
        <dt>Modificado</dt>
        <dd>
          <DateTime iso={product.updatedDate} />
        </dd>
      </dl>
      <div className="-mx-2 flex flex-wrap">{actions}</div>
    </article>
  );
}

// El nombre accesible lleva el UPC: "Eliminar 795106933306" se distingue de las demás filas.
function RowActions({
  product,
  isAdmin,
  onDelete,
}: {
  product: Product;
  isAdmin: boolean;
  onDelete: (product: Product) => void;
}) {
  return (
    <>
      <Link
        href={`/products/${product.id}`}
        className={buttonClass("text")}
        aria-label={`Ver ${product.upcCode}`}
      >
        Ver
      </Link>
      {isAdmin && (
        <Link
          href={`/products/${product.id}/edit`}
          className={buttonClass("text")}
          aria-label={`Editar ${product.upcCode}`}
        >
          Editar
        </Link>
      )}
      {isAdmin && (
        <Button
          variant="text-danger"
          aria-label={`Eliminar ${product.upcCode}`}
          onClick={() => onDelete(product)}
        >
          Eliminar
        </Button>
      )}
    </>
  );
}

function Description({ text }: { text: string | null }) {
  return text ? (
    <>{text}</>
  ) : (
    <span className="font-normal text-ink-muted">Sin descripción</span>
  );
}

// Seis filas con la forma de la tabla o de las tarjetas mientras carga el listado.
export function ProductListSkeleton() {
  const rows = Array.from({ length: 6 }, (_, index) => index);
  return (
    <div aria-busy="true" aria-label="Cargando productos">
      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <li key={row} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
            <span className="h-4 w-3/4 rounded bg-line" />
            <span className="h-4 w-1/2 rounded bg-line" />
            <span className="h-4 w-1/3 rounded bg-line" />
          </li>
        ))}
      </ul>
      <div className="hidden rounded-lg border border-line bg-surface md:block">
        {rows.map((row) => (
          <div key={row} className="flex gap-6 border-b border-line px-4 py-4 last:border-b-0">
            <span className="h-4 flex-[3] rounded bg-line" />
            <span className="h-4 flex-[2] rounded bg-line" />
            <span className="h-4 flex-1 rounded bg-line" />
            <span className="h-4 flex-1 rounded bg-line" />
            <span className="h-4 flex-1 rounded bg-line" />
          </div>
        ))}
      </div>
    </div>
  );
}
