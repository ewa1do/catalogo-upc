"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-gate";
import { NoPermissionNotice, ProductForm } from "@/components/product-form";
import { Alert, BackLink, Button, UpcCode } from "@/components/ui";
import { useProduct, useUpdateProduct } from "@/lib/queries";
import type { ProductInput } from "@/lib/types";

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = useAuth();
  const product = useProduct(id);
  const updateProduct = useUpdateProduct(id);

  function handleSubmit(input: ProductInput) {
    updateProduct.mutate(input, {
      onSuccess: () => {
        updateProduct.reset();
        router.push("/products?aviso=editado");
      },
    });
  }

  function content() {
    if (user.role !== "admin") {
      return <NoPermissionNotice />;
    }

    // El producto no existe al abrir la pantalla, o alguien lo borró mientras se editaba.
    if (product.error?.status === 404 || updateProduct.error?.status === 404) {
      return (
        <Alert
          tone="danger"
          action={
            <Link href="/products" className="text-action underline underline-offset-4">
              Volver a productos
            </Link>
          }
        >
          Este producto ya no existe.
        </Alert>
      );
    }

    if (product.error) {
      return (
        <Alert
          tone="danger"
          requestId={product.error.requestId}
          action={
            <Button variant="secondary" onClick={() => product.refetch()}>
              Reintentar
            </Button>
          }
        >
          {product.error.message}
        </Alert>
      );
    }

    if (!product.data) {
      return (
        <div aria-busy="true" aria-label="Cargando producto" className="h-80 rounded-lg bg-line" />
      );
    }

    // Con otra fecha de modificación, el formulario arranca de nuevo con los datos recargados.
    return (
      <ProductForm
        key={product.data.updatedDate}
        initialValues={{
          upcCode: product.data.upcCode,
          upcDescription: product.data.upcDescription ?? "",
          categoryCode: product.data.categoryCode,
          subCategoryCode: product.data.subCategoryCode,
        }}
        product={product.data}
        submitLabel="Guardar cambios"
        isSubmitting={updateProduct.isPending}
        apiError={updateProduct.error}
        onSubmit={handleSubmit}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <BackLink />
      <h1 className="text-2xl font-semibold leading-tight text-brand md:text-3xl">
        Editar producto
        {product.data && (
          <>
            {" "}
            <UpcCode code={product.data.upcCode} className="font-medium" />
          </>
        )}
      </h1>

      {content()}
    </div>
  );
}
