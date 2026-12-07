"use client";

import {
  PAGE_SIZES,
  PRODUCT_SORTS,
  type PageSize,
  type ProductListParams,
  type ProductSort,
} from "@/lib/list-params";
import { inputClass } from "./ui";

const SORT_LABELS: Record<ProductSort, string> = {
  updated_desc: "Última modificación primero",
  updated_asc: "Modificación más antigua primero",
  description_asc: "Descripción A → Z",
  description_desc: "Descripción Z → A",
};

// Selects "Ordenar por" y "Mostrar" del listado (SPEC 06). Cambian la URL al elegir, sin enviar un formulario, y
// vuelven a la página 1: la página 3 de un orden no tiene nada que ver con la página 3 de otro.
export function ListControls({
  params,
  onChange,
}: {
  params: ProductListParams;
  onChange: (next: ProductListParams) => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 md:flex md:items-end">
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor="sort" className="font-medium">
          Ordenar por
        </label>
        <select
          id="sort"
          value={params.sort}
          onChange={(event) =>
            onChange({ ...params, sort: event.target.value as ProductSort, page: 1 })
          }
          className={inputClass}
        >
          {PRODUCT_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="limit" className="font-medium">
          Mostrar
        </label>
        <select
          id="limit"
          value={String(params.limit)}
          onChange={(event) =>
            onChange({ ...params, limit: toPageSize(event.target.value), page: 1 })
          }
          className={`${inputClass} w-28`}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={String(size)}>
              {size === "all" ? "Todos" : size}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function toPageSize(value: string): PageSize {
  return value === "all" ? "all" : (Number(value) as PageSize);
}
