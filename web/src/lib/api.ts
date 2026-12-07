import { clearSession, getSession } from "./session";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

// Error de cualquier respuesta que no es 2xx. status 0 significa que la API no respondió.
export class ApiError extends Error {
  readonly status: number;
  readonly messages: string[];
  readonly requestId?: string;

  constructor(status: number, messages: string[], requestId?: string) {
    const sentences = messages.map(toSentence);
    super(sentences.join(" "));
    this.status = status;
    this.messages = sentences;
    this.requestId = requestId;
  }
}

interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
}

// Llama a la API con el token de la sesión. Devuelve el JSON de la respuesta (undefined en un 204) o
// lanza ApiError. El Front nunca manda X-Jwt-Secret ni un token en el body (decisiones 1 y 6).
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const response = await request(path, options);
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
}

// Para listados: el body es el arreglo y el total viaja en el header X-Total-Count (SPEC 06).
export async function apiFetchList<T>(
  path: string,
): Promise<{ items: T[]; total: number }> {
  const response = await request(path, {});
  const items = (await response.json()) as T[];
  const total = Number(response.headers.get("X-Total-Count") ?? items.length);
  return { items, total };
}

// Hace la petición y devuelve la respuesta si es 2xx. Si no, lanza ApiError.
async function request(
  path: string,
  { method = "GET", body }: ApiFetchOptions,
): Promise<Response> {
  const headers: Record<string, string> = {};
  const session = getSession();
  if (session) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, [
      `No se pudo conectar con la API en ${API_URL}. Verifica que esté levantada.`,
    ]);
  }

  if (response.ok) {
    return response;
  }

  const error = await readError(response);

  // Un 401 fuera del login es un token vencido o alterado: se cierra la sesión. La recarga completa también
  // vacía la caché de TanStack Query.
  const isLogin = method === "POST" && path === "/auth/login";
  if (response.status === 401 && !isLogin) {
    clearSession();
    window.location.replace("/login?sesion=vencida");
  }

  throw error;
}

// Lee el formato común de errores de la SPEC 03: { statusCode, error, message, requestId }.
async function readError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      message?: string | string[];
      requestId?: string;
    };
    const messages = Array.isArray(body.message)
      ? body.message
      : [body.message ?? response.statusText];
    return new ApiError(response.status, messages, body.requestId);
  } catch {
    return new ApiError(response.status, [
      `La API respondió ${response.status}.`,
    ]);
  }
}

// La API escribe sus mensajes sin punto final ("No existe un producto con el id 7"). En pantalla van como
// oraciones.
function toSentence(message: string): string {
  const text = message.trim();
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}
