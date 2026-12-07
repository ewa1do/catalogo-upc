import { useQuery } from "@tanstack/react-query";
import { ApiError, apiFetch } from "./api";
import type { Product } from "./types";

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
