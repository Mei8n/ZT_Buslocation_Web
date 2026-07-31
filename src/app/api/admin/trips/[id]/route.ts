import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import { db } from "../../../../../lib/db";
import {
  createStopTimeData,
  normalizeTripMetadata,
  serializeTripDetail,
  tripDetailSelect,
  type TripMetadataInput,
} from "../../../../../lib/trips/trip-data";
import {
  normalizeTripSchedule,
  TripScheduleError,
} from "../../../../../lib/trips/trip-schedule";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type UpdateTripRequest = TripMetadataInput & {
  action?: unknown;
  stopTimes?: unknown;
};

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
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
  const trip = await db.trip.findUnique({
    where: {
      id,
    },
    select: tripDetailSelect,
  });

  if (!trip) {
    return NextResponse.json(
      { error: "便が見つかりません" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    trip: serializeTripDetail(trip),
  });
}

export async function PATCH(
  request: Request,
  { params }: RouteContext,
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "不正なリクエストです" },
      { status: 403 },
    );
  }

  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await params;
  let body: UpdateTripRequest;

  try {
    body = (await request.json()) as UpdateTripRequest;
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  if (body.action === "archive") {
    const current = await db.trip.findUnique({
      where: {
        id,
      },
    });

    if (!current) {
      return NextResponse.json(
        { error: "便が見つかりません" },
        { status: 404 },
      );
    }

    if (!current.isActive || current.archivedAt) {
      return NextResponse.json(
        { error: "この便は既にアーカイブされています" },
        { status: 409 },
      );
    }

    const archived = await db.$transaction(
      async (transaction) => {
        const updated = await transaction.trip.update({
          where: {
            id,
          },
          data: {
            isActive: false,
            archivedAt: new Date(),
            updatedById: auth.session.user.id,
          },
          select: tripDetailSelect,
        });

        await transaction.auditLog.create({
          data: {
            userId: auth.session.user.id,
            action: "TRIP_ARCHIVED",
            entityType: "Trip",
            entityId: id,
            beforeData: {
              name: current.name,
              code: current.code,
              isActive: current.isActive,
              archivedAt:
                current.archivedAt?.toISOString() ?? null,
            },
            afterData: {
              name: updated.name,
              code: updated.code,
              isActive: updated.isActive,
              archivedAt:
                updated.archivedAt?.toISOString() ?? null,
            },
          },
        });

        return updated;
      },
    );

    return NextResponse.json({
      trip: serializeTripDetail(archived),
    });
  }

  try {
    const current = await db.trip.findUnique({
      where: {
        id,
      },
      select: tripDetailSelect,
    });

    if (!current) {
      return NextResponse.json(
        { error: "便が見つかりません" },
        { status: 404 },
      );
    }

    if (!current.isActive || current.archivedAt) {
      return NextResponse.json(
        { error: "アーカイブ済みの便は編集できません" },
        { status: 409 },
      );
    }

    const metadata = await normalizeTripMetadata(body);
    const schedule = await normalizeTripSchedule(
      metadata.routeId,
      body.stopTimes,
    );

    const updated = await db.$transaction(
      async (transaction) => {
        await transaction.tripStopTime.deleteMany({
          where: {
            tripId: id,
          },
        });

        await transaction.trip.update({
          where: {
            id,
          },
          data: {
            name: metadata.name,
            code: metadata.code,
            routeId: metadata.routeId,
            serviceCalendarId:
              metadata.serviceCalendarId,
            serviceDayType:
              metadata.serviceDayType,
            updatedById: auth.session.user.id,
          },
        });

        await transaction.tripStopTime.createMany({
          data: createStopTimeData(id, schedule),
        });

        await transaction.auditLog.create({
          data: {
            userId: auth.session.user.id,
            action: "TRIP_UPDATED",
            entityType: "Trip",
            entityId: id,
            beforeData: {
              name: current.name,
              code: current.code,
              routeId: current.routeId,
              serviceCalendarId:
                current.serviceCalendarId,
              serviceDayType:
                current.serviceDayType,
              stopCount: current.stopTimes.length,
            },
            afterData: {
              name: metadata.name,
              code: metadata.code,
              routeId: metadata.routeId,
              serviceCalendarId:
                metadata.serviceCalendarId,
              serviceDayType:
                metadata.serviceDayType,
              stopCount: schedule.stopTimes.length,
            },
          },
        });

        return transaction.trip.findUniqueOrThrow({
          where: {
            id,
          },
          select: tripDetailSelect,
        });
      },
    );

    return NextResponse.json({
      trip: serializeTripDetail(updated),
    });
  } catch (error) {
    if (error instanceof TripScheduleError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    if (isUniqueConstraintError(error)) {
      return NextResponse.json(
        {
          error:
            "同じ運行日カレンダー・運行区分・便コードの便が既に存在します",
        },
        { status: 409 },
      );
    }

    throw error;
  }
}
