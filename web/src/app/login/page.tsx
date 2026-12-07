"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Alert, Button, Field, inputClass } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { getSession, saveSession } from "@/lib/session";
import type { Session } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Con una sesión guardada no tiene sentido mostrar el login.
  useEffect(() => {
    if (getSession()) {
      router.replace("/products");
    }
  }, [router]);

  // El body usa `username`, el nombre del parámetro del PDF (SPEC 02). El email va sin espacios en los
  // extremos; la contraseña se manda tal cual.
  const login = useMutation<Session, ApiError>({
    mutationFn: () =>
      apiFetch<Session>("/auth/login", {
        method: "POST",
        body: { username: email.trim(), password },
      }),
    onSuccess: (session) => {
      saveSession(session);
      // Sin la caché anterior: ['me'] se vuelve a pedir con el token nuevo.
      queryClient.clear();
      router.replace("/products");
    },
  });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    login.mutate();
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px]">
        <h1 className="mb-6 text-3xl font-semibold leading-tight text-brand">
          Catálogo UPC
        </h1>

        <div className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-6">
          <h2 className="text-xl font-semibold leading-tight">Iniciar sesión</h2>

          <Suspense fallback={null}>
            <ExpiredSessionNotice />
          </Suspense>

          {login.error && <Alert tone="danger">{login.error.message}</Alert>}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field id="email" label="Correo electrónico">
              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
            </Field>
            <Field id="password" label="Contraseña">
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={inputClass}
              />
            </Field>
            <Button type="submit" disabled={login.isPending} className="mt-2 w-full">
              {login.isPending ? "Iniciando sesión…" : "Iniciar sesión"}
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}

// useSearchParams necesita un Suspense alrededor (cacheComponents en next.config.ts).
function ExpiredSessionNotice() {
  const searchParams = useSearchParams();
  if (searchParams.get("sesion") !== "vencida") {
    return null;
  }
  return <Alert tone="info">Tu sesión venció. Inicia sesión de nuevo.</Alert>;
}
