"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { ApiError } from "@/lib/api";
import { useCategories, useSubcategories } from "@/lib/queries";
import type { Product, ProductInput } from "@/lib/types";
import { generateUpc } from "@/lib/upc";
import {
  Alert,
  Button,
  ButtonLink,
  DateTime,
  Field,
  describedBy,
  inputClass,
} from "./ui";

type FieldName = keyof ProductInput;
type FormErrors = Partial<Record<FieldName, string>>;

export const EMPTY_PRODUCT: ProductInput = {
  upcCode: "",
  upcDescription: "",
  categoryCode: "",
  subCategoryCode: "",
};

// Mismas reglas que la API (SPEC 03). La API sigue siendo la autoridad: esto solo evita viajes inútiles.
function validate(values: ProductInput): FormErrors {
  const errors: FormErrors = {};
  const upc = values.upcCode.trim();
  if (!upc) {
    errors.upcCode = "Ingresa el código UPC.";
  } else if (!/^[0-9]{12}$/.test(upc)) {
    errors.upcCode = "El UPC debe tener exactamente 12 dígitos.";
  }
  if (values.upcDescription.trim().length > 500) {
    errors.upcDescription = "La descripción admite hasta 500 caracteres.";
  }
  if (!values.categoryCode) {
    errors.categoryCode = "Elige una categoría.";
  }
  if (!values.subCategoryCode) {
    errors.subCategoryCode = "Elige una subcategoría.";
  }
  return errors;
}

// En el orden en que aparecen: al enviar con errores, el foco va al primero.
const FIELD_ORDER: FieldName[] = [
  "upcCode",
  "upcDescription",
  "categoryCode",
  "subCategoryCode",
];

// Formulario compartido de alta y edición. Solo envía los cuatro campos: la auditoría se muestra y no se
// envía (decisión 8 de la SPEC 00).
export function ProductForm({
  initialValues,
  product,
  submitLabel,
  isSubmitting,
  apiError,
  onSubmit,
}: {
  initialValues: ProductInput;
  // En la edición, el producto para mostrar su auditoría.
  product?: Product;
  submitLabel: string;
  isSubmitting: boolean;
  apiError: ApiError | null;
  onSubmit: (input: ProductInput) => void;
}) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitted, setSubmitted] = useState(false);
  // El 409 que ya se resolvió generando otro UPC: deja de mostrarse bajo el campo hasta el próximo envío.
  const [dismissedApiError, setDismissedApiError] = useState<ApiError | null>(null);
  const categories = useCategories();
  const subcategories = useSubcategories(values.categoryCode);

  // Next conserva las páginas ocultas en el DOM (Activity): los ids no se pueden repetir entre alta y edición.
  const formId = useId();
  const ids: Record<FieldName, string> = {
    upcCode: `${formId}-upc`,
    upcDescription: `${formId}-description`,
    categoryCode: `${formId}-category`,
    subCategoryCode: `${formId}-subcategory`,
  };

  function setField(name: FieldName, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  // Selects dependientes: otra categoría deja la subcategoría vacía, porque la elegida ya no le pertenece.
  function setCategory(categoryCode: string) {
    setValues((current) => ({ ...current, categoryCode, subCategoryCode: "" }));
  }

  // Solo en el alta (SPEC 06): cambiar el UPC de un producto existente por uno al azar no es un caso de uso real.
  // Llena el campo y borra su error, también el 409 de un UPC que ya existía.
  function fillGeneratedUpc() {
    setField("upcCode", generateUpc());
    setErrors((current) => ({ ...current, upcCode: undefined }));
    setDismissedApiError(apiError);
  }

  // Después del primer envío, se vuelve a validar al salir de cada campo.
  function handleBlur() {
    if (submitted) {
      setErrors(validate(values));
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    const found = validate(values);
    setErrors(found);
    const firstInvalid = FIELD_ORDER.find((name) => found[name]);
    if (firstInvalid) {
      document.getElementById(ids[firstInvalid])?.focus();
      return;
    }
    onSubmit({
      upcCode: values.upcCode.trim(),
      upcDescription: values.upcDescription.trim(),
      categoryCode: values.categoryCode,
      subCategoryCode: values.subCategoryCode,
    });
  }

  // El 409 de la API va bajo el campo UPC. Los demás errores, en una alerta arriba del formulario.
  const upcError =
    errors.upcCode ??
    (apiError?.status === 409 && apiError !== dismissedApiError
      ? apiError.message
      : undefined);
  const formError = apiError && apiError.status !== 409 ? apiError : null;

  const fieldProps = (name: FieldName, hint?: string) => ({
    id: ids[name],
    "aria-invalid": name === "upcCode" ? Boolean(upcError) : Boolean(errors[name]),
    "aria-describedby": describedBy(ids[name], {
      hint,
      error: name === "upcCode" ? upcError : errors[name],
    }),
    onBlur: handleBlur,
  });

  const upcHint = "12 dígitos, incluidos los ceros a la izquierda.";

  let subcategoryPlaceholder = "Elige una subcategoría";
  if (!values.categoryCode) {
    subcategoryPlaceholder = "Primero elige una categoría";
  } else if (subcategories.isPending) {
    subcategoryPlaceholder = "Cargando subcategorías…";
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-5 md:p-6"
    >
      {formError && (
        <Alert tone="danger" requestId={formError.requestId}>
          {formError.messages.length > 1 ? (
            <ul className="list-disc pl-5">
              {formError.messages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          ) : (
            formError.message
          )}
        </Alert>
      )}

      {categories.error && (
        <Alert
          tone="danger"
          requestId={categories.error.requestId}
          action={
            <Button variant="secondary" onClick={() => categories.refetch()}>
              Reintentar
            </Button>
          }
        >
          {categories.error.message}
        </Alert>
      )}

      {subcategories.error && (
        <Alert
          tone="danger"
          requestId={subcategories.error.requestId}
          action={
            <Button variant="secondary" onClick={() => subcategories.refetch()}>
              Reintentar
            </Button>
          }
        >
          {subcategories.error.message}
        </Alert>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Field id={ids.upcCode} label="Código UPC" hint={upcHint} error={upcError}>
          <div className="flex gap-2">
            <input
              {...fieldProps("upcCode", upcHint)}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              value={values.upcCode}
              onChange={(event) => setField("upcCode", event.target.value)}
              className={`${inputClass} min-w-0 flex-1 font-mono`}
            />
            {!product && (
              <Button variant="secondary" onClick={fillGeneratedUpc} className="shrink-0">
                Generar UPC
              </Button>
            )}
          </div>
        </Field>

        <Field
          id={ids.upcDescription}
          label="Descripción (opcional)"
          error={errors.upcDescription}
        >
          <input
            {...fieldProps("upcDescription")}
            type="text"
            value={values.upcDescription}
            onChange={(event) => setField("upcDescription", event.target.value)}
            className={inputClass}
          />
        </Field>

        <Field id={ids.categoryCode} label="Categoría" error={errors.categoryCode}>
          <select
            {...fieldProps("categoryCode")}
            value={values.categoryCode}
            onChange={(event) => setCategory(event.target.value)}
            className={inputClass}
          >
            <option value="">
              {categories.isPending ? "Cargando categorías…" : "Elige una categoría"}
            </option>
            {categories.data?.map((category) => (
              <option key={category.code} value={category.code}>
                {category.name ?? category.code}
              </option>
            ))}
          </select>
        </Field>

        <Field
          id={ids.subCategoryCode}
          label="Subcategoría"
          error={errors.subCategoryCode}
        >
          <select
            {...fieldProps("subCategoryCode")}
            value={values.subCategoryCode}
            disabled={!values.categoryCode}
            onChange={(event) => setField("subCategoryCode", event.target.value)}
            className={inputClass}
          >
            <option value="">{subcategoryPlaceholder}</option>
            {subcategories.data?.map((subcategory) => (
              <option key={subcategory.code} value={subcategory.code}>
                {subcategory.name ?? subcategory.code}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <section className="border-t border-line pt-4 text-sm text-ink-muted">
        <h2 className="sr-only">Registro</h2>
        {product ? (
          <dl className="flex flex-col gap-1">
            <div>
              <dt className="inline">Alta: </dt>
              <dd className="inline">
                <DateTime iso={product.dateAdded} /> por {product.addedBy}
              </dd>
            </div>
            <div>
              <dt className="inline">Última modificación: </dt>
              <dd className="inline">
                <DateTime iso={product.updatedDate} />
                {product.modifiedBy && ` por ${product.modifiedBy}`}
              </dd>
            </div>
          </dl>
        ) : (
          <p>La fecha y el usuario se registran al guardar.</p>
        )}
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <ButtonLink href={product ? `/products/${product.id}` : "/products"} variant="secondary">
          Cancelar
        </ButtonLink>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Guardando…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

// Lo que ve el manager si entra por URL a crear o editar (HU-04 #3). La API igual respondería 403.
export function NoPermissionNotice() {
  return (
    <Alert
      tone="danger"
      action={
        <Link href="/products" className="text-action underline underline-offset-4">
          Volver a productos
        </Link>
      }
    >
      No tienes permiso para crear ni editar productos.
    </Alert>
  );
}
