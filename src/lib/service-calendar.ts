import { ServiceDayType } from "@prisma/client";

export const SERVICE_DAY_TYPES = [
  ServiceDayType.WEEKDAY,
  ServiceDayType.SATURDAY,
  ServiceDayType.HOLIDAY,
  ServiceDayType.NO_SERVICE,
] as const;

export const WEEKDAY_KEYS = [
  "sundayType",
  "mondayType",
  "tuesdayType",
  "wednesdayType",
  "thursdayType",
  "fridayType",
  "saturdayType",
] as const;

export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export type WeeklyServiceTypes = Record<
  WeekdayKey,
  ServiceDayType
>;

export function isServiceDayType(
  value: unknown,
): value is ServiceDayType {
  return (
    typeof value === "string" &&
    SERVICE_DAY_TYPES.includes(value as ServiceDayType)
  );
}

export function parseDateOnly(value: unknown): Date | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return null;
  }

  const [yearText, monthText, dayText] = value.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function currentTokyoDateString(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

export function calendarContainsDate(
  validFrom: Date,
  validTo: Date,
  date: Date,
): boolean {
  return date >= validFrom && date <= validTo;
}

export function weeklyTypesFromCalendar(calendar: {
  mondayType: ServiceDayType;
  tuesdayType: ServiceDayType;
  wednesdayType: ServiceDayType;
  thursdayType: ServiceDayType;
  fridayType: ServiceDayType;
  saturdayType: ServiceDayType;
  sundayType: ServiceDayType;
}): WeeklyServiceTypes {
  return {
    sundayType: calendar.sundayType,
    mondayType: calendar.mondayType,
    tuesdayType: calendar.tuesdayType,
    wednesdayType: calendar.wednesdayType,
    thursdayType: calendar.thursdayType,
    fridayType: calendar.fridayType,
    saturdayType: calendar.saturdayType,
  };
}

export function resolveServiceDayType(
  weeklyTypes: WeeklyServiceTypes,
  date: Date,
  exceptionType: ServiceDayType | null = null,
): ServiceDayType {
  if (exceptionType !== null) {
    return exceptionType;
  }

  return weeklyTypes[WEEKDAY_KEYS[date.getUTCDay()]];
}
