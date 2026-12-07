"use client";

import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useRef } from "react";
import { useDeleteProduct } from "@/lib/queries";
import type { Product } from "@/lib/types";
import { Alert, Button, UpcCode } from "./ui";

// Confirmación de borrado con <dialog> nativo: atrapa el foco y se cierra con Esc sin librerías. Quien lo
// abre lo monta con el producto elegido y lo desmonta en onClose.
// Con onDeleted (el listado), quien lo abrió muestra el aviso y se queda en su página, orden y búsqueda (SPEC 06).
// Sin onDeleted (el detalle), navega al listado con ?aviso=eliminado.
export function DeleteProductDialog({
  product,
  onClose,
  onDeleted,
}: {
  product: Product;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const deleteProduct = useDeleteProduct();

  // Se abre al montarse, con el foco en "Cancelar": la opción segura. Se cierra al desmontarse, y también
  // cuando Next oculta la página con Activity. Cerrarlo devuelve el foco al botón que lo abrió.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => dialog?.close();
  }, []);

  function cancel() {
    if (!deleteProduct.isPending) {
      onClose();
    }
  }

  // mutateAsync y no los callbacks de mutate: si era el único producto de la última página, al recargarse el
  // listado se desmonta la lista (y con ella este diálogo) mientras pasa a la página anterior, y TanStack Query
  // no llama los callbacks de mutate en un componente desmontado. La promesa se resuelve igual.
  async function confirm() {
    try {
      await deleteProduct.mutateAsync(product);
    } catch {
      return; // El error se muestra en el diálogo con deleteProduct.error.
    }
    onClose();
    if (onDeleted) {
      onDeleted();
    } else {
      router.push("/products?aviso=eliminado");
    }
  }

  const description = product.upcDescription ?? "Sin descripción";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Esc: quien abrió el diálogo lo desmonta. Mientras se borra, no se cierra.
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-line bg-surface p-6 text-ink"
    >
      <div className="flex flex-col gap-4">
        <h2 id={titleId} className="text-xl font-semibold leading-tight">
          ¿Eliminar este producto?
        </h2>
        <p>
          Se eliminará «{description}» (UPC <UpcCode code={product.upcCode} />). Esta
          acción no se puede deshacer.
        </p>

        {deleteProduct.error && (
          <Alert tone="danger" requestId={deleteProduct.error.requestId}>
            {deleteProduct.error.message}
          </Alert>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            ref={cancelRef}
            variant="secondary"
            disabled={deleteProduct.isPending}
            onClick={cancel}
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            disabled={deleteProduct.isPending}
            onClick={confirm}
          >
            {deleteProduct.isPending ? "Eliminando…" : "Eliminar producto"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
