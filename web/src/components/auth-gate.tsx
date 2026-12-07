"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession } from "@/lib/session";
import type { SessionUser } from "@/lib/types";
import { AppHeader, AppHeaderSkeleton } from "./app-header";
import { Alert, Button } from "./ui";

const AuthContext = createContext<SessionUser | null>(null);

// El usuario de GET /auth/me. Solo se usa dentro de las rutas protegidas, donde AuthGate ya lo cargó.
export function useAuth(): SessionUser {
  const user = useContext(AuthContext);
  if (!user) {
    throw new Error("useAuth se usa dentro de AuthGate");
  }
  return user;
}

// Sin sesión en localStorage devuelve null, sin llamar a la API. Un token inválido responde 401, y apiFetch
// cierra la sesión y lleva a /login?sesion=vencida.
async function fetchMe(): Promise<SessionUser | null> {
  if (!getSession()) {
    return null;
  }
  return apiFetch<SessionUser>("/auth/me");
}

// Protege las rutas de (app): valida la sesión con la API al entrar y entrega el usuario por contexto. El rol
// que decide qué acciones se ven sale de aquí, no de localStorage.
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const me = useQuery<SessionUser | null, ApiError>({
    queryKey: ["me"],
    queryFn: fetchMe,
  });

  useEffect(() => {
    if (me.data === null) {
      router.replace("/login");
    }
  }, [me.data, router]);

  if (me.data) {
    return (
      <AuthContext.Provider value={me.data}>
        <AppHeader user={me.data} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8 lg:px-8">
          {children}
        </main>
      </AuthContext.Provider>
    );
  }

  // Un 401 ya está navegando al login. Cualquier otro error (API apagada, 5xx) se puede reintentar.
  if (me.error && me.error.status !== 401) {
    return (
      <>
        <AppHeaderSkeleton />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8 lg:px-8">
          <Alert
            tone="danger"
            requestId={me.error.requestId}
            action={
              <Button variant="secondary" onClick={() => me.refetch()}>
                Reintentar
              </Button>
            }
          >
            {me.error.message}
          </Alert>
        </main>
      </>
    );
  }

  return <AppHeaderSkeleton />;
}
