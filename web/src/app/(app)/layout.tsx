import { Suspense } from "react";
import { AuthGate } from "@/components/auth-gate";

// Todas las rutas de este grupo necesitan sesión. No se usa proxy de Next: el token vive en localStorage y el
// servidor no lo ve (decisión 14 de la SPEC 00).
// El Suspense es para useParams y useSearchParams en las páginas (cacheComponents en next.config.ts).
export default function ProtectedLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthGate>
      <Suspense>{children}</Suspense>
    </AuthGate>
  );
}
