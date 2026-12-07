import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "./api";
import type { Category, Product, ProductInput, Subcategory } from "./types";

// Lecturas y escrituras de la API con TanStack Query. Las claves están en la SPEC 04.

export function useProducts() {
  return useQuery<Product[], ApiError>({
    queryKey: ["products"],
    queryFn: () => apiFetch<Product[]>("/products"),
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
      return queryClient.invalidateQueries({ queryKey: ["products"], exact: true });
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
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["products"], exact: true }),
  });
}

// El body del PUT lleva solo los cuatro campos. Invalidar ["products"] recarga el listado y también el detalle
// ["products", id], porque TanStack Query compara las claves por prefijo.
export function useUpdateProduct(id: string) {
  const queryClient = useQueryClient();
  return useMutation<Product, ApiError, ProductInput>({
    mutationFn: (input) =>
      apiFetch<Product>(`/products/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: input,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
}
