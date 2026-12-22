const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = formatter.formatToParts(utcDate);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const hour = map['hour'] === 24 ? 0 : (map['hour'] ?? 0);
  const asUtc = Date.UTC(
    map['year'] ?? 1970,
    (map['month'] ?? 1) - 1,
    map['day'] ?? 1,
    hour,
    map['minute'] ?? 0,
    map['second'] ?? 0,
  );
  return asUtc - utcDate.getTime();
}

/**
 * Converts a local calendar date (YYYY-MM-DD) and wall-clock time (HH:MM)
 * in the given IANA time zone into a UTC Date instant.
 */
export function localDateTimeToUtc(
  localDate: string,
  localTime: string,
  timeZone: string,
): Date {
  const dm = DATE_RE.exec(localDate.trim());
  const tm = TIME_RE.exec(localTime.trim());
  if (!dm || !tm) {
    throw new Error('Expected date as YYYY-MM-DD and time as HH:MM');
  }

  // Validate timezone early.
  Intl.DateTimeFormat('en-US', { timeZone });

  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);

  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(naiveUtc), timeZone);
  const candidate = naiveUtc - offset1;
  // Re-evaluate offset at candidate instant for DST boundaries.
  const offset2 = getTimeZoneOffsetMs(new Date(candidate), timeZone);
  return new Date(naiveUtc - offset2);
}

export function formatLocalDateTime(instant: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(instant);
  } catch {
    return instant.toISOString();
  }
}

export function getLocalDateString(instant: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(instant);
}
