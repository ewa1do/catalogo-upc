import type { Session } from "./types";

// La sesión vive en localStorage (decisión 14 de la SPEC 00). Estas funciones solo se llaman en el
// navegador, desde efectos o eventos: nunca durante el render del servidor.
const SESSION_KEY = "catalogo-upc.session";

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) {
      return null;
    }
    const session = JSON.parse(raw) as Session;
    return session.accessToken ? session : null;
  } catch {
    // Un valor que no es JSON cuenta como sin sesión.
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}
