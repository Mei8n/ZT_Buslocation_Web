import {
  Prisma,
  ServiceDayType,
} from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import { db } from "../../../../lib/db";
import {
  createStopTimeData,
  normalizeTripMetadata,
  serializeTripDetail,
  tripDetailSelect,
  type TripMetadataInput,
} from "../../../../lib/trips/trip-data";
import {
  normalizeTripSchedule,
  TripScheduleError,
} from "../../../../lib/trips/trip-schedule";

export const runtime = "nodejs";

const MAX_QUERY_LENGTH = 200;

type CreateTripRequest = TripMetadataInput & {
  stopTimes?: unknown;
};

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function GET(
  request: Request,
): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.trim() ?? "";
  const dayType = url.searchParams.get("serviceDayType");

  if (query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json(
      { error: "検索文字列が長すぎます" },
      { status: 400 },
    );
  }

  if (
    dayType &&
    dayType !== ServiceDayType.WEEKDAY &&
    dayType !== ServiceDayType.SATURDAY &&
    dayType !== ServiceDayType.HOLIDAY
  ) {
    return NextResponse.json(
      { error: "運行区分が不正です" },
      { status: 400 },
    );
  }

  const trips = await db.trip.findMany({
    where: {
      isActive: true,
      archivedAt: null,
      ...(query
        ? {
            OR: [
              {
                name: {
                  contains: query,
                },
              },
              {
                code: {
                  contains: query,
                },
              },
              {
                route: {
                  name: {
                    contains: query,
                  },
                },
              },
            ],
          }
        : {}),
      ...(dayType
        ? {
            serviceDayType:
              dayType as ServiceDayType,
          }
        : {}),
    },
    orderBy: [
      { serviceDayType: "asc" },
      { code: "asc" },
      { name: "asc" },
    ],
    take: 500,
    select: {
      id: true,
      name: true,
      code: true,
      serviceDayType: true,
      updatedAt: true,
      route: {
        select: {
          id: true,
          name: true,
          version: true,
        },
      },
      serviceCalendar: {
        select: {
          id: true,
          name: true,
        },
      },
      stopTimes: {
        orderBy: {
          sequence: "asc",
        },
        select: {
          sequence: true,
          arrivalSeconds: true,
          departureSeconds: true,
          mode: true,
          stop: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    trips: trips.map((trip) => ({
      id: trip.id,
      name: trip.name,
      code: trip.code,
      serviceDayType: trip.serviceDayType,
      route: trip.route,
      serviceCalendar: trip.serviceCalendar,
      stopCount: trip.stopTimes.length,
      firstStop: trip.stopTimes[0]
        ? {
            name: trip.stopTimes[0].stop.name,
            departureSeconds:
              trip.stopTimes[0].departureSeconds,
          }
        : null,
      lastStop: trip.stopTimes.at(-1)
        ? {
            name: trip.stopTimes.at(-1)!.stop.name,
            arrivalSeconds:
              trip.stopTimes.at(-1)!.arrivalSeconds,
          }
        : null,
      updatedAt: trip.updatedAt.toISOString(),
    })),
  });
}

export async function POST(
  request: Request,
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

  let body: CreateTripRequest;

  try {
    body = (await request.json()) as CreateTripRequest;
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  try {
    const metadata = await normalizeTripMetadata(body);
    const schedule = await normalizeTripSchedule(
      metadata.routeId,
      body.stopTimes,
    );

    const trip = await db.$transaction(
      async (transaction) => {
        const created = await transaction.trip.create({
          data: {
            name: metadata.name,
            code: metadata.code,
            routeId: metadata.routeId,
            serviceCalendarId:
              metadata.serviceCalendarId,
            serviceDayType:
              metadata.serviceDayType,
            createdById: auth.session.user.id,
            updatedById: auth.session.user.id,
          },
        });

        await transaction.tripStopTime.createMany({
          data: createStopTimeData(
            created.id,
            schedule,
          ),
        });

        await transaction.auditLog.create({
          data: {
            userId: auth.session.user.id,
            action: "TRIP_CREATED",
            entityType: "Trip",
            entityId: created.id,
            afterData: {
              name: created.name,
              code: created.code,
              routeId: created.routeId,
              serviceCalendarId:
                created.serviceCalendarId,
              serviceDayType:
                created.serviceDayType,
              stopCount: schedule.stopTimes.length,
            },
          },
        });

        return transaction.trip.findUniqueOrThrow({
          where: {
            id: created.id,
          },
          select: tripDetailSelect,
        });
      },
    );

    return NextResponse.json(
      {
        trip: serializeTripDetail(trip),
      },
      { status: 201 },
    );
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
