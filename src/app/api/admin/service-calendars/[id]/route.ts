import { Prisma, ServiceDayType } from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import { db } from "../../../../../lib/db";
import {
  formatDateOnly,
  weeklyTypesFromCalendar,
} from "../../../../../lib/service-calendar";
import {
  normalizeServiceCalendarInput,
  type NormalizedServiceCalendarInput,
} from "../../../../../lib/service-calendar-validation";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function jsonError(error: string, status = 400): NextResponse {
  return NextResponse.json({ error }, { status });
}

function serializeDetail(calendar: {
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
  createdAt: Date;
  updatedAt: Date;
  exceptions: Array<{
    id: string;
    date: Date;
    serviceDayType: ServiceDayType;
    note: string | null;
  }>;
}) {
  return {
    id: calendar.id,
    name: calendar.name,
    description: calendar.description,
    validFrom: formatDateOnly(calendar.validFrom),
    validTo: formatDateOnly(calendar.validTo),
    weeklyTypes: weeklyTypesFromCalendar(calendar),
    isActive: calendar.isActive,
    archivedAt: calendar.archivedAt?.toISOString() ?? null,
    createdAt: calendar.createdAt.toISOString(),
    updatedAt: calendar.updatedAt.toISOString(),
    exceptions: calendar.exceptions.map((exception) => ({
      id: exception.id,
      date: formatDateOnly(exception.date),
      serviceDayType: exception.serviceDayType,
      note: exception.note,
    })),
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

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await params;
  const calendar = await db.serviceCalendar.findUnique({
    where: { id },
    include: {
      exceptions: {
        orderBy: { date: "asc" },
      },
    },
  });

  if (!calendar) {
    return jsonError("運行日カレンダーが見つかりません", 404);
  }

  return NextResponse.json({
    serviceCalendar: serializeDetail(calendar),
  });
}

export async function PATCH(
  request: Request,
  { params }: RouteContext,
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return jsonError("不正なリクエストです", 403);
  }

  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await params;
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return jsonError("リクエストの形式が不正です");
  }

  if (
    typeof body === "object" &&
    body !== null &&
    !Array.isArray(body) &&
    "isActive" in body &&
    (body as { isActive?: unknown }).isActive === false &&
    Object.keys(body).length === 1
  ) {
    const activeTripCount = await db.trip.count({
      where: {
        serviceCalendarId: id,
        isActive: true,
        archivedAt: null,
      },
    });

    if (activeTripCount > 0) {
      return jsonError(
        "運行中の便で使用しているカレンダーはアーカイブできません",
        409,
      );
    }

    const archived = await db.$transaction(async (transaction) => {
      const current = await transaction.serviceCalendar.findUnique({
        where: { id },
        include: {
          exceptions: { orderBy: { date: "asc" } },
        },
      });

      if (!current) {
        return null;
      }

      const updated = await transaction.serviceCalendar.update({
        where: { id },
        data: {
          isActive: false,
          archivedAt: current.archivedAt ?? new Date(),
          updatedById: auth.session.user.id,
        },
      });

      await transaction.auditLog.create({
        data: {
          userId: auth.session.user.id,
          action: "SERVICE_CALENDAR_ARCHIVED",
          entityType: "ServiceCalendar",
          entityId: id,
          beforeData: {
            name: current.name,
            validFrom: formatDateOnly(current.validFrom),
            validTo: formatDateOnly(current.validTo),
            isActive: current.isActive,
          },
          afterData: {
            name: updated.name,
            validFrom: formatDateOnly(updated.validFrom),
            validTo: formatDateOnly(updated.validTo),
            isActive: updated.isActive,
            archivedAt: updated.archivedAt?.toISOString() ?? null,
          },
        },
      });

      return updated;
    });

    if (!archived) {
      return jsonError("運行日カレンダーが見つかりません", 404);
    }

    return NextResponse.json({
      serviceCalendar: {
        id: archived.id,
        name: archived.name,
        isActive: archived.isActive,
      },
    });
  }

  const normalized = normalizeServiceCalendarInput(body);

  if (!normalized.ok) {
    return jsonError(normalized.error);
  }

  const data = normalized.data;
  const current = await db.serviceCalendar.findUnique({
    where: { id },
    include: {
      exceptions: { orderBy: { date: "asc" } },
    },
  });

  if (!current) {
    return jsonError("運行日カレンダーが見つかりません", 404);
  }

  if (!current.isActive || current.archivedAt !== null) {
    return jsonError(
      "アーカイブ済みの運行日カレンダーは編集できません",
      409,
    );
  }

  const overlap = await db.serviceCalendar.findFirst({
    where: {
      id: { not: id },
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

  const updated = await db.$transaction(async (transaction) => {
    await transaction.serviceCalendarException.deleteMany({
      where: { serviceCalendarId: id },
    });

    const calendar = await transaction.serviceCalendar.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description,
        validFrom: data.validFrom,
        validTo: data.validTo,
        ...data.weeklyTypes,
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
        exceptions: { orderBy: { date: "asc" } },
      },
    });

    await transaction.auditLog.create({
      data: {
        userId: auth.session.user.id,
        action: "SERVICE_CALENDAR_UPDATED",
        entityType: "ServiceCalendar",
        entityId: id,
        beforeData: {
          name: current.name,
          description: current.description,
          validFrom: formatDateOnly(current.validFrom),
          validTo: formatDateOnly(current.validTo),
          weeklyTypes: weeklyTypesFromCalendar(current),
          exceptions: current.exceptions.map((exception) => ({
            date: formatDateOnly(exception.date),
            serviceDayType: exception.serviceDayType,
            note: exception.note,
          })),
        } as Prisma.InputJsonValue,
        afterData: auditData(data) as Prisma.InputJsonValue,
      },
    });

    return calendar;
  });

  return NextResponse.json({
    serviceCalendar: serializeDetail(updated),
  });
}
