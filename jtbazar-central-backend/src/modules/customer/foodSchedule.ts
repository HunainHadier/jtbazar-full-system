export type FoodScheduleDecision = boolean | null;

function partsForTimezone(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

/**
 * Returns null when a product has no configured item schedule. Otherwise
 * returns whether ordering is currently allowed in the schedule's timezone.
 */
export function foodScheduleAllowsOrdering(metadataRaw: unknown, now = new Date()): FoodScheduleDecision {
  if (!metadataRaw || typeof metadataRaw !== 'object' || Array.isArray(metadataRaw)) return null;
  const metadata = metadataRaw as Record<string, any>;
  const schedule = metadata.availability_schedule;
  if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) return null;

  const weekly = schedule.weekly && typeof schedule.weekly === 'object' && !Array.isArray(schedule.weekly)
    ? schedule.weekly as Record<string, unknown>
    : {};
  const overrides = Array.isArray(schedule.date_overrides) ? schedule.date_overrides : [];
  const hasWeeklyWindows = Object.values(weekly).some((value) => Array.isArray(value) && value.length > 0);
  if (!hasWeeklyWindows && overrides.length === 0) return null;

  const timezone = typeof schedule.timezone === 'string' && schedule.timezone.trim()
    ? schedule.timezone
    : 'Asia/Karachi';
  let local: Record<string, string>;
  try {
    local = partsForTimezone(now, timezone) as Record<string, string>;
  } catch {
    local = partsForTimezone(now, 'Asia/Karachi') as Record<string, string>;
  }

  const date = `${local.year}-${local.month}-${local.day}`;
  const weekday = String(local.weekday ?? '').toLowerCase();
  const time = `${local.hour}:${local.minute}`;
  const override = overrides.find((row: any) => row && row.date === date);

  if (override) {
    if (override.status !== 'available') return false;
    const slots = Array.isArray(override.slots) ? override.slots : [];
    if (!slots.length) return true;
    return slots.some((slot: any) => typeof slot?.start === 'string' && typeof slot?.end === 'string' &&
      slot.start <= time && time < slot.end);
  }

  const slots = Array.isArray(weekly[weekday]) ? weekly[weekday] as Array<Record<string, unknown>> : [];
  return slots.some((slot) => typeof slot.start === 'string' && typeof slot.end === 'string' &&
    slot.start <= time && time < slot.end);
}
