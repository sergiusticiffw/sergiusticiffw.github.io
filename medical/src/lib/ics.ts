export type CalendarEvent = {
  id: string;
  title: string;
  startsAt: string;
  location?: string | null;
  description?: string | null;
  durationMinutes?: number;
};

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

/** RFC 5545 folds lines longer than 75 octets. */
function foldLine(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      parts.push(current);
      current = " ";
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n");
}

export function buildIcs(events: CalendarEvent[], now: Date = new Date()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dosar medical//Programari//RO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const event of events) {
    const start = new Date(event.startsAt);
    if (Number.isNaN(start.getTime())) {
      continue;
    }
    const end = new Date(start.getTime() + (event.durationMinutes ?? 30) * 60_000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.id}@dosar-medical`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escapeText(event.title)}`,
    );
    if (event.location?.trim()) {
      lines.push(`LOCATION:${escapeText(event.location.trim())}`);
    }
    if (event.description?.trim()) {
      lines.push(`DESCRIPTION:${escapeText(event.description.trim())}`);
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
