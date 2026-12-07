// Fechas en hora de El Salvador para todos, sin importar la zona del equipo. La API las manda en UTC.
const dateFormatter = new Intl.DateTimeFormat("es-SV", {
  timeZone: "America/El_Salvador",
  dateStyle: "short",
  timeStyle: "short",
});

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}
