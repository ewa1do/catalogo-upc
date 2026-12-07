"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-gate";
import {
  EMPTY_PRODUCT,
  NoPermissionNotice,
  ProductForm,
} from "@/components/product-form";
import { BackLink } from "@/components/ui";
import { useCreateProduct } from "@/lib/queries";
import type { ProductInput } from "@/lib/types";

export default function NewProductPage() {
  const router = useRouter();
  const user = useAuth();
  const createProduct = useCreateProduct();
  // Next conserva la página oculta al salir (Activity). Cambiar la key deja el formulario vacío para el
  // próximo alta.
  const [formKey, setFormKey] = useState(0);

  function handleSubmit(input: ProductInput) {
    createProduct.mutate(input, {
      onSuccess: () => {
        setFormKey((key) => key + 1);
        createProduct.reset();
        router.push("/products?aviso=creado");
      },
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <BackLink />
      <h1 className="text-2xl font-semibold leading-tight text-brand md:text-3xl">
        Nuevo producto
      </h1>

      {user.role === "admin" ? (
        <ProductForm
          key={formKey}
          initialValues={EMPTY_PRODUCT}
          submitLabel="Guardar producto"
          isSubmitting={createProduct.isPending}
          apiError={createProduct.error}
          onSubmit={handleSubmit}
        />
      ) : (
        <NoPermissionNotice />
      )}
    </div>
  );
}
