// The app shows dates and times in US Eastern (the portfolio's head office
// and the seed's clock). The database stores timestamptz. These convert
// between the two without a date library.

const ZONE = "America/New_York";

const PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZoneName: "longOffset",
});

export type EtParts = { date: string; time: string; seconds: string; offset: string };

/** Eastern wall-clock parts of an instant: date "YYYY-MM-DD", time "HH:MM", offset "-04:00". */
export function etParts(instant: string | Date): EtParts {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(d.getTime())) throw new Error(`etParts: invalid timestamp ${String(instant)}`);
  const p = Object.fromEntries(PARTS.formatToParts(d).map((x) => [x.type, x.value]));
  const offset = p.timeZoneName === "GMT" ? "+00:00" : p.timeZoneName.replace("GMT", "");
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, seconds: p.second, offset };
}

/** "2026-10-19T21:19:00-04:00" for an instant, in Eastern time. */
export function toEtIso(instant: string | Date): string {
  const p = etParts(instant);
  return `${p.date}T${p.time}:${p.seconds}${p.offset}`;
}

/** The instant for an Eastern wall-clock date + "HH:MM", as an ISO string with the right offset (EDT or EST). */
export function fromEtWallClock(date: string, time: string): string {
  // The offset is -04:00 or -05:00; try both and keep the one that reads back the same.
  for (const offset of ["-04:00", "-05:00"]) {
    const iso = `${date}T${time}:00${offset}`;
    const back = etParts(iso);
    if (back.date === date && back.time === time) return iso;
  }
  // Wall-clock times skipped by the spring-forward change: use EST.
  return `${date}T${time}:00-05:00`;
}
