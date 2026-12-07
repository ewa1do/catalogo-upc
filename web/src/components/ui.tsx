import Link from "next/link";
import { formatDate } from "@/lib/format";

// Piezas mínimas que se repiten en las pantallas. Solo clases de Tailwind con los tokens de globals.css.

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

const buttonBase = `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-base font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

const buttonVariants = {
  primary: "bg-action text-white hover:bg-action-hover active:bg-action-hover",
  secondary: "border border-line bg-surface text-ink hover:bg-canvas",
  danger: "bg-danger text-white hover:bg-danger/90",
  // Botón de texto, para las acciones de cada fila.
  text: "px-2 text-action underline-offset-4 hover:underline",
  "text-danger": "px-2 text-danger underline-offset-4 hover:underline",
};

type ButtonVariant = keyof typeof buttonVariants;

export function buttonClass(variant: ButtonVariant = "primary"): string {
  return `${buttonBase} ${buttonVariants[variant]}`;
}

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: React.ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={`${buttonClass(variant)} ${className}`}
      {...props}
    />
  );
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: React.ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={`${buttonClass(variant)} ${className}`} {...props} />;
}

// Enlace de vuelta al listado, arriba de las pantallas de detalle, alta y edición.
export function BackLink() {
  return (
    <Link
      href="/products"
      className={`self-start rounded text-action underline-offset-4 hover:underline ${focusRing}`}
    >
      ← Productos
    </Link>
  );
}

export const inputClass = `block min-h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink placeholder:text-ink-muted aria-invalid:border-danger disabled:bg-canvas disabled:text-ink-muted ${focusRing}`;

// Etiqueta, control, ayuda y error de un campo. El control enlaza la ayuda y el error con
// aria-describedby usando describedBy(id, ...).
export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function describedBy(
  id: string,
  { hint, error }: { hint?: string; error?: string },
): string | undefined {
  const ids = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

const alertTones = {
  danger: "border-danger/40 text-danger",
  success: "border-success/40 text-success",
  info: "border-line text-ink",
};

// Mensaje con icono: el estado nunca se comunica solo con color.
export function Alert({
  tone,
  children,
  requestId,
  action,
}: {
  tone: keyof typeof alertTones;
  children: React.ReactNode;
  requestId?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-lg border bg-surface p-4 ${alertTones[tone]}`}
    >
      <AlertIcon tone={tone} />
      <div className="flex flex-1 flex-col gap-2">
        <div className="font-medium">{children}</div>
        {requestId && (
          <p className="text-sm text-ink-muted">
            Código de soporte: <span className="font-mono">{requestId}</span>
          </p>
        )}
        {action && <div>{action}</div>}
      </div>
    </div>
  );
}

function AlertIcon({ tone }: { tone: keyof typeof alertTones }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="mt-0.5 size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
    >
      <circle cx="10" cy="10" r="8" />
      {tone === "success" ? (
        <path d="m6.5 10.5 2.5 2.5 4.5-5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M10 6v5m0 3h.01" strokeLinecap="round" />
      )}
    </svg>
  );
}

// Etiqueta de un código de categoría o subcategoría.
export function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded border border-line bg-canvas px-1.5 py-0.5 text-sm tabular-nums text-ink">
      {children}
    </span>
  );
}

// El UPC siempre en Plex Mono: los 12 dígitos quedan alineados y se comparan a simple vista.
export function UpcCode({
  code,
  className = "",
}: {
  code: string;
  className?: string;
}) {
  return <span className={`font-mono ${className}`}>{code}</span>;
}

// Hora de El Salvador en pantalla y el UTC exacto de la API en dateTime y title.
export function DateTime({ iso }: { iso: string | null }) {
  if (!iso) {
    return <span className="text-ink-muted">Sin registro</span>;
  }
  // "26/11/25, 11:03 a. m.": si no cabe en una línea, se corta entre la fecha y la hora, nunca dentro.
  const [date, time] = formatDate(iso).split(", ");
  return (
    <time dateTime={iso} title={iso} className="tabular-nums">
      <span className="whitespace-nowrap">{date},</span>{" "}
      <span className="whitespace-nowrap">{time}</span>
    </time>
  );
}
