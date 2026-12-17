export type ZoneId = string;

export const WARSAW_TIMEZONE = 'Europe/Warsaw';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/**
 * Zwraca datę YYYY-MM-DD w strefie czasowej Europe/Warsaw dla podanego obiektu Date.
 */
export function getWarsawDateIso(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: WARSAW_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Zwraca godzinę, minutę i sekundę w strefie czasowej Europe/Warsaw.
 */
export function getWarsawTimeParts(date: Date = new Date()): {
  dateIso: string;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: WARSAW_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map = new Map<string, string>();
  for (const part of parts) {
    if (part.type !== 'literal') {
      map.set(part.type, part.value);
    }
  }

  return {
    dateIso: `${map.get('year')}-${map.get('month')}-${map.get('day')}`,
    hour: Number(map.get('hour') ?? '0'),
    minute: Number(map.get('minute') ?? '0'),
    second: Number(map.get('second') ?? '0'),
  };
}

/**
 * Parsuje datę kalendarzową YYYY-MM-DD na UTC midnight timestamp (odporne na DST).
 */
export function parseIsoDateUtcMs(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new Error(`Nieprawidłowy format daty (oczekiwano YYYY-MM-DD): ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Nieistniejąca data kalendarzowa: ${isoDate}`);
  }
  return ms;
}

export function formatUtcMsToIso(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Zwraca poniedziałek (YYYY-MM-DD) dla dowolnej daty kalendarzowej YYYY-MM-DD.
 */
export function normalizeToMonday(isoDate: string): string {
  const ms = parseIsoDateUtcMs(isoDate);
  const dayOfWeek = new Date(ms).getUTCDay();
  const offsetFromMonday = (dayOfWeek + 6) % 7;
  return formatUtcMsToIso(ms - offsetFromMonday * MS_PER_DAY);
}

/**
 * Zwraca poniedziałek (YYYY-MM-DD) bieżącego tygodnia w strefie Europe/Warsaw.
 */
export function getWarsawMonday(date: Date = new Date()): string {
  return normalizeToMonday(getWarsawDateIso(date));
}

/**
 * Przesuwa datę poniedziałku o określoną liczbę tygodni.
 */
export function addWeeks(mondayIso: string, deltaWeeks: number): string {
  const ms = parseIsoDateUtcMs(normalizeToMonday(mondayIso));
  return formatUtcMsToIso(ms + deltaWeeks * MS_PER_WEEK);
}

/**
 * Zwraca dokładną różnicę w pełnych tygodniach (target - anchor).
 */
export function diffWeeks(targetMondayIso: string, anchorMondayIso: string): number {
  const targetMs = parseIsoDateUtcMs(normalizeToMonday(targetMondayIso));
  const anchorMs = parseIsoDateUtcMs(normalizeToMonday(anchorMondayIso));
  return Math.round((targetMs - anchorMs) / MS_PER_WEEK);
}

/**
 * Formatuje zakres poniedziałek–niedziela po polsku, np. "07.12 – 13.12.2026".
 */
export function formatWeekRangePl(mondayIso: string): string {
  const startMs = parseIsoDateUtcMs(normalizeToMonday(mondayIso));
  const endMs = startMs + 6 * MS_PER_DAY;
  const start = new Date(startMs);
  const end = new Date(endMs);

  const sDay = String(start.getUTCDate()).padStart(2, '0');
  const sMonth = String(start.getUTCMonth() + 1).padStart(2, '0');
  const sYear = start.getUTCFullYear();

  const eDay = String(end.getUTCDate()).padStart(2, '0');
  const eMonth = String(end.getUTCMonth() + 1).padStart(2, '0');
  const eYear = end.getUTCFullYear();

  if (sYear !== eYear) {
    return `${sDay}.${sMonth}.${sYear} – ${eDay}.${eMonth}.${eYear}`;
  }
  return `${sDay}.${sMonth} – ${eDay}.${eMonth}.${eYear}`;
}

/**
 * Formatuje znacznik czasu ISO w strefie Europe/Warsaw (np. "09.12.2026, 20:30").
 */
export function formatTimestampPl(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: WARSAW_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Zwraca długość cyklu rotacji (liczba uczestników w rotacji, minimum 1).
 */
export function getCycleLength(participantCount: number): number {
  return Math.max(1, participantCount);
}

/**
 * Zwraca numer tygodnia w N-tygodniowym cyklu (1..N).
 */
export function getCycleWeekNumber(
  mondayIso: string,
  anchorMondayIso: string,
  participantCount: number,
): number {
  const cycleLen = getCycleLength(participantCount);
  const delta = diffWeeks(mondayIso, anchorMondayIso);
  const mod = ((delta % cycleLen) + cycleLen) % cycleLen;
  return mod + 1;
}

/**
 * Zwraca mapę { [zoneId]: userId } dla dowolnej liczby aktywnych stref oraz dowolnej liczby domowników.
 * Wzór: strefa o indeksie z w tygodniu +w przypada osobie na pozycji ((z - w) mod P + P) mod P.
 * - Gdy P === Z: klasyczna rotacja 1-do-1 (każdy ma 1 strefę i przesuwa się co tydzień o 1 pozycję).
 * - Gdy Z > P: wszystkie strefy są obsadzone, a obciążenie rotuje równomiernie między P osobami.
 * - Gdy P > Z: w każdym tygodniu Z osób ma po 1 strefie, a P - Z osób ma tydzień wolny (cykl P tygodni).
 */
export function getWeekAssignments(
  mondayIso: string,
  anchorMondayIso: string,
  rotationOrder: readonly string[],
  zoneIds: readonly ZoneId[],
): Record<ZoneId, string> {
  const result: Record<ZoneId, string> = {};
  if (rotationOrder.length === 0 || zoneIds.length === 0) {
    return result;
  }
  const pCount = rotationOrder.length;
  const w = diffWeeks(mondayIso, anchorMondayIso);
  zoneIds.forEach((zoneId, zoneIndex) => {
    const personIndex = (((zoneIndex - w) % pCount) + pCount) % pCount;
    result[zoneId] = rotationOrder[personIndex];
  });
  return result;
}

/**
 * Zwraca listę identyfikatorów stref przypisanych użytkownikowi w wybranym tygodniu.
 */
export function getAssignedZonesForUser(
  userId: string,
  mondayIso: string,
  anchorMondayIso: string,
  rotationOrder: readonly string[],
  zoneIds: readonly ZoneId[],
): ZoneId[] {
  if (!rotationOrder.includes(userId) || zoneIds.length === 0) {
    return [];
  }
  const assignments = getWeekAssignments(mondayIso, anchorMondayIso, rotationOrder, zoneIds);
  return zoneIds.filter((zoneId) => assignments[zoneId] === userId);
}

/**
 * Wylicza liczbę milisekund do najbliższego poniedziałku o 00:00:00 w strefie Europe/Warsaw.
 */
export function msUntilNextWarsawMonday(now: Date = new Date()): number {
  const currentMonday = getWarsawMonday(now);
  const nextMonday = addWeeks(currentMonday, 1);

  const approxUtc = parseIsoDateUtcMs(nextMonday) - 60 * 60 * 1000;
  let candidate = approxUtc;

  for (let offsetMinutes = -180; offsetMinutes <= 180; offsetMinutes += 1) {
    const probe = new Date(parseIsoDateUtcMs(nextMonday) + offsetMinutes * 60 * 1000);
    const parts = getWarsawTimeParts(probe);
    if (parts.dateIso === nextMonday && parts.hour === 0 && parts.minute === 0) {
      candidate = probe.getTime() - parts.second * 1000;
      break;
    }
  }

  const diff = candidate - now.getTime();
  return Math.max(1000, diff);
}
