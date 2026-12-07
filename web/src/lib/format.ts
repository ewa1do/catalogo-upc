// Fechas en hora de El Salvador para todos, sin importar la zona del equipo. La API las manda en UTC.
const dateFormatter = new Intl.DateTimeFormat("es-SV", {
  timeZone: "America/El_Salvador",
  dateStyle: "short",
  timeStyle: "short",
});

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

// Para buscar sin distinguir mayúsculas ni tildes: "Azúcar" y "azucar" son iguales.
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
