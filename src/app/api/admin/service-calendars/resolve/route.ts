import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { db } from "../../../../../lib/db";
import {
  currentTokyoDateString,
  formatDateOnly,
  parseDateOnly,
  resolveServiceDayType,
  weeklyTypesFromCalendar,
} from "../../../../../lib/service-calendar";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const dateText =
    url.searchParams.get("date")?.trim() ||
    currentTokyoDateString();
  const calendarId =
    url.searchParams.get("calendarId")?.trim() || null;
  const date = parseDateOnly(dateText);

  if (!date) {
    return NextResponse.json(
      { error: "日付をYYYY-MM-DD形式で指定してください" },
      { status: 400 },
    );
  }

  const calendar = await db.serviceCalendar.findFirst({
    where: {
      ...(calendarId ? { id: calendarId } : {}),
      isActive: true,
      archivedAt: null,
      validFrom: { lte: date },
      validTo: { gte: date },
    },
    orderBy: { validFrom: "desc" },
    include: {
      exceptions: {
        where: { date },
        take: 1,
      },
    },
  });

  if (!calendar) {
    return NextResponse.json(
      {
        error:
          "指定日に適用できる運行日カレンダーがありません",
      },
      { status: 404 },
    );
  }

  const exception = calendar.exceptions[0] ?? null;
  const serviceDayType = resolveServiceDayType(
    weeklyTypesFromCalendar(calendar),
    date,
    exception?.serviceDayType ?? null,
  );

  return NextResponse.json({
    resolution: {
      date: formatDateOnly(date),
      serviceDayType,
      source: exception ? "EXCEPTION" : "WEEKLY_RULE",
      exceptionNote: exception?.note ?? null,
      serviceCalendar: {
        id: calendar.id,
        name: calendar.name,
        validFrom: formatDateOnly(calendar.validFrom),
        validTo: formatDateOnly(calendar.validTo),
      },
    },
  });
}
