"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearSession } from "@/lib/session";
import type { Role, SessionUser } from "@/lib/types";

const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrador",
  manager: "Consulta",
};

const barFocus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

const container =
  "mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 md:px-6 lg:px-8";

// Barra superior. En el móvil, el email, el rol y "Cerrar sesión" van en un menú desplegable.
export function AppHeader({ user }: { user: SessionUser }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);

  // Borra el token y la caché: la siguiente sesión no ve datos de esta.
  function logout() {
    clearSession();
    queryClient.clear();
    router.replace("/login");
  }

  const roleLabel = ROLE_LABELS[user.role];

  return (
    <header className="bg-brand text-white">
      <div className={`${container} min-h-14`}>
        <Link
          href="/products"
          className={`rounded text-lg font-semibold ${barFocus}`}
        >
          Catálogo UPC
        </Link>

        <div className="hidden items-center gap-4 md:flex">
          <span className="text-sm">{user.email}</span>
          <span className="rounded border border-white/40 px-1.5 py-0.5 text-sm">
            {roleLabel}
          </span>
          <button
            type="button"
            onClick={logout}
            className={`min-h-11 rounded-md px-3 font-medium underline-offset-4 hover:underline ${barFocus}`}
          >
            Cerrar sesión
          </button>
        </div>

        <button
          type="button"
          className={`inline-flex size-11 items-center justify-center rounded-md md:hidden ${barFocus}`}
          aria-expanded={menuOpen}
          aria-controls="user-menu"
          aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            {menuOpen ? (
              <path d="M6 6l12 12M18 6 6 18" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </div>

      {menuOpen && (
        <div id="user-menu" className="border-t border-white/20 md:hidden">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3">
            <span className="break-all">{user.email}</span>
            <span className="text-sm">{roleLabel}</span>
            <button
              type="button"
              onClick={logout}
              className={`min-h-11 self-start rounded-md font-medium underline underline-offset-4 ${barFocus}`}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

// Lo que se ve mientras responde /auth/me: la barra sin datos del usuario.
export function AppHeaderSkeleton() {
  return (
    <header className="bg-brand text-white" aria-busy="true">
      <div className={`${container} min-h-14`}>
        <span className="text-lg font-semibold">Catálogo UPC</span>
        <span className="hidden h-4 w-48 rounded bg-white/20 md:block" />
      </div>
    </header>
  );
}
