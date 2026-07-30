import { ServiceDayType } from "@prisma/client";

import {
  formatDateOnly,
  isServiceDayType,
  parseDateOnly,
  type WeeklyServiceTypes,
} from "./service-calendar";

export const MAX_SERVICE_CALENDAR_NAME_LENGTH = 200;
export const MAX_SERVICE_CALENDAR_DESCRIPTION_LENGTH = 2_000;
export const MAX_SERVICE_CALENDAR_EXCEPTION_NOTE_LENGTH = 300;
export const MAX_SERVICE_CALENDAR_EXCEPTIONS = 2_000;

export type NormalizedServiceCalendarException = {
  date: Date;
  dateText: string;
  serviceDayType: ServiceDayType;
  note: string | null;
};

export type NormalizedServiceCalendarInput = {
  name: string;
  description: string | null;
  validFrom: Date;
  validTo: Date;
  validFromText: string;
  validToText: string;
  weeklyTypes: WeeklyServiceTypes;
  exceptions: NormalizedServiceCalendarException[];
};

type ValidationResult =
  | {
      ok: true;
      data: NormalizedServiceCalendarInput;
    }
  | {
      ok: false;
      error: string;
    };

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export function normalizeServiceCalendarInput(
  value: unknown,
): ValidationResult {
  if (!isRecord(value)) {
    return {
      ok: false,
      error: "リクエストの形式が不正です",
    };
  }

  const name =
    typeof value.name === "string" ? value.name.trim() : "";

  if (
    name.length < 1 ||
    name.length > MAX_SERVICE_CALENDAR_NAME_LENGTH
  ) {
    return {
      ok: false,
      error:
        `カレンダー名は1文字以上` +
        `${MAX_SERVICE_CALENDAR_NAME_LENGTH}文字以下にしてください`,
    };
  }

  const description =
    typeof value.description === "string"
      ? value.description.trim()
      : "";

  if (
    description.length >
    MAX_SERVICE_CALENDAR_DESCRIPTION_LENGTH
  ) {
    return {
      ok: false,
      error:
        `説明は${MAX_SERVICE_CALENDAR_DESCRIPTION_LENGTH}` +
        "文字以下にしてください",
    };
  }

  const validFrom = parseDateOnly(value.validFrom);
  const validTo = parseDateOnly(value.validTo);

  if (!validFrom || !validTo) {
    return {
      ok: false,
      error: "有効期間を正しい日付で指定してください",
    };
  }

  if (validFrom > validTo) {
    return {
      ok: false,
      error: "有効期間の開始日は終了日以前にしてください",
    };
  }

  if (!isRecord(value.weeklyTypes)) {
    return {
      ok: false,
      error: "曜日別の運行区分を指定してください",
    };
  }

  const weeklyTypeSource = value.weeklyTypes;
  const weeklyTypeKeys = [
    "mondayType",
    "tuesdayType",
    "wednesdayType",
    "thursdayType",
    "fridayType",
    "saturdayType",
    "sundayType",
  ] as const;

  for (const key of weeklyTypeKeys) {
    if (!isServiceDayType(weeklyTypeSource[key])) {
      return {
        ok: false,
        error: "曜日別の運行区分が不正です",
      };
    }
  }

  const weeklyTypes: WeeklyServiceTypes = {
    mondayType: weeklyTypeSource.mondayType as ServiceDayType,
    tuesdayType: weeklyTypeSource.tuesdayType as ServiceDayType,
    wednesdayType:
      weeklyTypeSource.wednesdayType as ServiceDayType,
    thursdayType: weeklyTypeSource.thursdayType as ServiceDayType,
    fridayType: weeklyTypeSource.fridayType as ServiceDayType,
    saturdayType: weeklyTypeSource.saturdayType as ServiceDayType,
    sundayType: weeklyTypeSource.sundayType as ServiceDayType,
  };

  if (!Array.isArray(value.exceptions)) {
    return {
      ok: false,
      error: "日付別例外を配列で指定してください",
    };
  }

  if (
    value.exceptions.length > MAX_SERVICE_CALENDAR_EXCEPTIONS
  ) {
    return {
      ok: false,
      error:
        `日付別例外は${MAX_SERVICE_CALENDAR_EXCEPTIONS}` +
        "件以下にしてください",
    };
  }

  const exceptions: NormalizedServiceCalendarException[] = [];
  const usedDates = new Set<string>();

  for (
    let index = 0;
    index < value.exceptions.length;
    index += 1
  ) {
    const source = value.exceptions[index];

    if (!isRecord(source)) {
      return {
        ok: false,
        error: `日付別例外${index + 1}の形式が不正です`,
      };
    }

    const date = parseDateOnly(source.date);

    if (!date) {
      return {
        ok: false,
        error: `日付別例外${index + 1}の日付が不正です`,
      };
    }

    if (date < validFrom || date > validTo) {
      return {
        ok: false,
        error:
          `日付別例外${index + 1}は` +
          "カレンダーの有効期間内に指定してください",
      };
    }

    const dateText = formatDateOnly(date);

    if (usedDates.has(dateText)) {
      return {
        ok: false,
        error: `${dateText}の日付別例外が重複しています`,
      };
    }

    if (!isServiceDayType(source.serviceDayType)) {
      return {
        ok: false,
        error:
          `日付別例外${index + 1}の運行区分が不正です`,
      };
    }

    const note =
      typeof source.note === "string" ? source.note.trim() : "";

    if (
      note.length >
      MAX_SERVICE_CALENDAR_EXCEPTION_NOTE_LENGTH
    ) {
      return {
        ok: false,
        error:
          `日付別例外${index + 1}のメモは` +
          `${MAX_SERVICE_CALENDAR_EXCEPTION_NOTE_LENGTH}` +
          "文字以下にしてください",
      };
    }

    usedDates.add(dateText);
    exceptions.push({
      date,
      dateText,
      serviceDayType: source.serviceDayType,
      note: note || null,
    });
  }

  exceptions.sort(
    (left, right) => left.date.getTime() - right.date.getTime(),
  );

  return {
    ok: true,
    data: {
      name,
      description: description || null,
      validFrom,
      validTo,
      validFromText: formatDateOnly(validFrom),
      validToText: formatDateOnly(validTo),
      weeklyTypes,
      exceptions,
    },
  };
}
