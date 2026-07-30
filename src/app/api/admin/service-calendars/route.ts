import { Prisma, ServiceDayType } from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import { db } from "../../../../lib/db";
import {
  calendarContainsDate,
  currentTokyoDateString,
  formatDateOnly,
  parseDateOnly,
  resolveServiceDayType,
  weeklyTypesFromCalendar,
} from "../../../../lib/service-calendar";
import {
  MAX_SERVICE_CALENDAR_NAME_LENGTH,
  normalizeServiceCalendarInput,
  type NormalizedServiceCalendarInput,
} from "../../../../lib/service-calendar-validation";

export const runtime = "nodejs";

function jsonError(error: string, status = 400): NextResponse {
  return NextResponse.json({ error }, { status });
}

function serializeSummary(calendar: {
  id: string;
  name: string;
  description: string | null;
  validFrom: Date;
  validTo: Date;
  mondayType: ServiceDayType;
  tuesdayType: ServiceDayType;
  wednesdayType: ServiceDayType;
  thursdayType: ServiceDayType;
  fridayType: ServiceDayType;
  saturdayType: ServiceDayType;
  sundayType: ServiceDayType;
  isActive: boolean;
  archivedAt: Date | null;
  updatedAt: Date;
  exceptions: Array<{
    serviceDayType: ServiceDayType;
  }>;
  _count: {
    exceptions: number;
  };
}, today: Date) {
  const todayType = calendarContainsDate(
    calendar.validFrom,
    calendar.validTo,
    today,
  )
    ? resolveServiceDayType(
        weeklyTypesFromCalendar(calendar),
        today,
        calendar.exceptions[0]?.serviceDayType ?? null,
      )
    : null;

  return {
    id: calendar.id,
    name: calendar.name,
    description: calendar.description,
    validFrom: formatDateOnly(calendar.validFrom),
    validTo: formatDateOnly(calendar.validTo),
    weeklyTypes: weeklyTypesFromCalendar(calendar),
    exceptionCount: calendar._count.exceptions,
    todayType,
    isActive: calendar.isActive,
    archivedAt: calendar.archivedAt?.toISOString() ?? null,
    updatedAt: calendar.updatedAt.toISOString(),
  };
}

function auditData(data: NormalizedServiceCalendarInput) {
  return {
    name: data.name,
    description: data.description,
    validFrom: data.validFromText,
    validTo: data.validToText,
    weeklyTypes: data.weeklyTypes,
    exceptions: data.exceptions.map((exception) => ({
      date: exception.dateText,
      serviceDayType: exception.serviceDayType,
      note: exception.note,
    })),
  };
}

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.trim() ?? "";

  if (query.length > MAX_SERVICE_CALENDAR_NAME_LENGTH) {
    return jsonError("検索文字列が長すぎます");
  }

  const todayText = currentTokyoDateString();
  const today = parseDateOnly(todayText);

  if (!today) {
    return jsonError("現在日付を判定できませんでした", 500);
  }

  const calendars = await db.serviceCalendar.findMany({
    where: {
      isActive: true,
      archivedAt: null,
      ...(query
        ? {
            name: {
              contains: query,
            },
          }
        : {}),
    },
    orderBy: [
      { validFrom: "desc" },
      { name: "asc" },
    ],
    take: 300,
    select: {
      id: true,
      name: true,
      description: true,
      validFrom: true,
      validTo: true,
      mondayType: true,
      tuesdayType: true,
      wednesdayType: true,
      thursdayType: true,
      fridayType: true,
      saturdayType: true,
      sundayType: true,
      isActive: true,
      archivedAt: true,
      updatedAt: true,
      exceptions: {
        where: { date: today },
        select: { serviceDayType: true },
        take: 1,
      },
      _count: {
        select: { exceptions: true },
      },
    },
  });

  return NextResponse.json({
    today: todayText,
    serviceCalendars: calendars.map((calendar) =>
      serializeSummary(calendar, today),
    ),
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return jsonError("不正なリクエストです", 403);
  }

  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return jsonError("リクエストの形式が不正です");
  }

  const normalized = normalizeServiceCalendarInput(body);

  if (!normalized.ok) {
    return jsonError(normalized.error);
  }

  const data = normalized.data;
  const overlap = await db.serviceCalendar.findFirst({
    where: {
      isActive: true,
      archivedAt: null,
      validFrom: { lte: data.validTo },
      validTo: { gte: data.validFrom },
    },
    select: { id: true, name: true },
  });

  if (overlap) {
    return jsonError(
      `有効期間が「${overlap.name}」と重複しています`,
      409,
    );
  }

  const created = await db.$transaction(async (transaction) => {
    const calendar = await transaction.serviceCalendar.create({
      data: {
        name: data.name,
        description: data.description,
        validFrom: data.validFrom,
        validTo: data.validTo,
        ...data.weeklyTypes,
        createdById: auth.session.user.id,
        updatedById: auth.session.user.id,
        exceptions: {
          create: data.exceptions.map((exception) => ({
            date: exception.date,
            serviceDayType: exception.serviceDayType,
            note: exception.note,
          })),
        },
      },
      include: {
        exceptions: {
          orderBy: { date: "asc" },
        },
      },
    });

    await transaction.auditLog.create({
      data: {
        userId: auth.session.user.id,
        action: "SERVICE_CALENDAR_CREATED",
        entityType: "ServiceCalendar",
        entityId: calendar.id,
        afterData: auditData(data) as Prisma.InputJsonValue,
      },
    });

    return calendar;
  });

  return NextResponse.json(
    {
      serviceCalendar: {
        id: created.id,
        name: created.name,
      },
    },
    { status: 201 },
  );
}
