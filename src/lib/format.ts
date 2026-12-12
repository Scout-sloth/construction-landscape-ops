export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** `datetime-local` value (YYYY-MM-DDTHH:mm) in America/Los_Angeles. */
export function localDateTimeInputValue(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return formatted.replace(" ", "T");
}

/** Parse a `datetime-local` string as America/Los_Angeles wall time. */
export function parsePacificDateTime(value: string): Date {
  const match = value.trim().match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (!match) {
    const fallback = new Date(value);
    if (Number.isNaN(fallback.getTime())) {
      throw new Error("Invalid interaction date");
    }
    return fallback;
  }
  const [, ymd, hour, minute, second = "00"] = match;
  const probe = new Date(`${ymd}T12:00:00Z`);
  const tzName =
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      timeZoneName: "longOffset",
    })
      .formatToParts(probe)
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT-08:00";
  const offset =
    tzName.match(/GMT([+-]\d{2}:\d{2})/)?.[1] ??
    tzName.match(/GMT([+-]\d{1,2})/)?.[1]?.replace(/^([+-])(\d)$/, "$10$2:00") ??
    "-08:00";
  const normalizedOffset = offset.includes(":")
    ? offset
    : `${offset}:00`.replace(/^([+-])(\d):/, "$10$2:");
  const parsed = new Date(`${ymd}T${hour}:${minute}:${second}${normalizedOffset}`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid interaction date");
  }
  return parsed;
}
