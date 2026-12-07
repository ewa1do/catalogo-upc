import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError, apiFetch, apiFetchList } from "./api";
import { type ProductListParams, toApiQuery } from "./list-params";
import type { Category, Product, ProductInput, Subcategory } from "./types";

// Lecturas y escrituras de la API con TanStack Query. Las claves están en las SPEC 04 y 06.

// Prefijo de todas las páginas del listado: invalidarlo recarga cualquier combinación de página, orden y búsqueda.
const PRODUCT_LISTS = ["products", "list"] as const;

// Una página del listado y el total de X-Total-Count. keepPreviousData: al cambiar de página o de orden, la
// tabla actual se queda hasta que llega la siguiente, sin parpadear con el esqueleto de carga.
export function useProducts(params: ProductListParams) {
  return useQuery<{ items: Product[]; total: number }, ApiError>({
    queryKey: [...PRODUCT_LISTS, params],
    queryFn: () => apiFetchList<Product>(`/products${toApiQuery(params)}`),
    placeholderData: keepPreviousData,
  });
}

// El id llega como texto desde la URL. Si no es un número, la API responde 400 con la explicación.
export function useProduct(id: string) {
  return useQuery<Product, ApiError>({
    queryKey: ["products", id],
    queryFn: () => apiFetch<Product>(`/products/${encodeURIComponent(id)}`),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, Product>({
    mutationFn: (product) =>
      apiFetch<void>(`/products/${product.id}`, { method: "DELETE" }),
    // El detalle se quita de la caché sin volver a pedirlo (daría 404), y el listado se recarga antes de navegar.
    onSuccess: (_data, product) => {
      queryClient.removeQueries({ queryKey: ["products", String(product.id)] });
      return queryClient.invalidateQueries({ queryKey: PRODUCT_LISTS });
    },
  });
}

export function useCategories() {
  return useQuery<Category[], ApiError>({
    queryKey: ["categories"],
    queryFn: () => apiFetch<Category[]>("/categories"),
  });
}

// Subcategorías de una categoría (HU-E3). Sin categoría elegida no se pide nada.
export function useSubcategories(categoryCode: string) {
  return useQuery<Subcategory[], ApiError>({
    queryKey: ["subcategories", categoryCode],
    queryFn: () =>
      apiFetch<Subcategory[]>(
        `/categories/${encodeURIComponent(categoryCode)}/subcategories`,
      ),
    enabled: categoryCode !== "",
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation<Product, ApiError, ProductInput>({
    mutationFn: (input) =>
      apiFetch<Product>("/products", { method: "POST", body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PRODUCT_LISTS }),
  });
}

// El body del PUT lleva solo los cuatro campos. Recarga el listado y el detalle del producto editado.
export function useUpdateProduct(id: string) {
  const queryClient = useQueryClient();
  return useMutation<Product, ApiError, ProductInput>({
    mutationFn: (input) =>
      apiFetch<Product>(`/products/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: PRODUCT_LISTS }),
        queryClient.invalidateQueries({ queryKey: ["products", id] }),
      ]),
  });
}
