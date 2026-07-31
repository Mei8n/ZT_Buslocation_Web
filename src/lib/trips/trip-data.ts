import {
  Prisma,
  ServiceDayType,
  StopTimeMode,
} from "@prisma/client";

import { db } from "../db";
import {
  formatServiceSeconds,
  type NormalizedTripSchedule,
  TripScheduleError,
} from "./trip-schedule";

export const MAX_TRIP_NAME_LENGTH = 200;
export const MAX_TRIP_CODE_LENGTH = 80;

export type TripMetadataInput = {
  name?: unknown;
  code?: unknown;
  routeId?: unknown;
  serviceCalendarId?: unknown;
  serviceDayType?: unknown;
};

export type NormalizedTripMetadata = {
  name: string;
  code: string;
  routeId: string;
  serviceCalendarId: string;
  serviceDayType: ServiceDayType;
};

export const tripDetailSelect = {
  id: true,
  name: true,
  code: true,
  routeId: true,
  serviceCalendarId: true,
  serviceDayType: true,
  isActive: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  route: {
    select: {
      id: true,
      name: true,
      version: true,
      isActive: true,
      archivedAt: true,
    },
  },
  serviceCalendar: {
    select: {
      id: true,
      name: true,
      validFrom: true,
      validTo: true,
      isActive: true,
      archivedAt: true,
    },
  },
  stopTimes: {
    orderBy: {
      sequence: "asc" as const,
    },
    select: {
      id: true,
      routePointId: true,
      sequence: true,
      stopId: true,
      mode: true,
      arrivalSeconds: true,
      departureSeconds: true,
      cumulativeDistanceMeters: true,
      stop: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.TripSelect;

export type TripDetailRecord = Prisma.TripGetPayload<{
  select: typeof tripDetailSelect;
}>;

export function isTripServiceDayType(
  value: unknown,
): value is ServiceDayType {
  return (
    value === ServiceDayType.WEEKDAY ||
    value === ServiceDayType.SATURDAY ||
    value === ServiceDayType.HOLIDAY
  );
}

export async function normalizeTripMetadata(
  input: TripMetadataInput,
): Promise<NormalizedTripMetadata> {
  const name =
    typeof input.name === "string"
      ? input.name.trim()
      : "";
  const code =
    typeof input.code === "string"
      ? input.code.trim()
      : "";
  const routeId =
    typeof input.routeId === "string"
      ? input.routeId.trim()
      : "";
  const serviceCalendarId =
    typeof input.serviceCalendarId === "string"
      ? input.serviceCalendarId.trim()
      : "";

  if (
    name.length < 1 ||
    name.length > MAX_TRIP_NAME_LENGTH
  ) {
    throw new TripScheduleError(
      `便名は1文字以上${MAX_TRIP_NAME_LENGTH}文字以下にしてください`,
    );
  }

  if (
    code.length < 1 ||
    code.length > MAX_TRIP_CODE_LENGTH
  ) {
    throw new TripScheduleError(
      `便コードは1文字以上${MAX_TRIP_CODE_LENGTH}文字以下にしてください`,
    );
  }

  if (!routeId) {
    throw new TripScheduleError(
      "完成経路を選択してください",
    );
  }

  if (!serviceCalendarId) {
    throw new TripScheduleError(
      "運行日カレンダーを選択してください",
    );
  }

  if (!isTripServiceDayType(input.serviceDayType)) {
    throw new TripScheduleError(
      "便の運行区分は平日・土曜・日祝から選択してください",
    );
  }

  const calendar = await db.serviceCalendar.findFirst({
    where: {
      id: serviceCalendarId,
      isActive: true,
      archivedAt: null,
    },
    select: {
      id: true,
    },
  });

  if (!calendar) {
    throw new TripScheduleError(
      "運行日カレンダーが見つかりません",
      404,
    );
  }

  return {
    name,
    code,
    routeId,
    serviceCalendarId,
    serviceDayType: input.serviceDayType,
  };
}

export function createStopTimeData(
  tripId: string,
  schedule: NormalizedTripSchedule,
) {
  return schedule.stopTimes.map((item) => ({
    tripId,
    routePointId: item.routePointId,
    sequence: item.sequence,
    stopId: item.stopId,
    mode: item.mode,
    arrivalSeconds: item.arrivalSeconds,
    departureSeconds: item.departureSeconds,
    cumulativeDistanceMeters:
      item.cumulativeDistanceMeters,
  }));
}

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function serializeTripDetail(
  trip: TripDetailRecord,
) {
  return {
    id: trip.id,
    name: trip.name,
    code: trip.code,
    routeId: trip.routeId,
    serviceCalendarId: trip.serviceCalendarId,
    serviceDayType: trip.serviceDayType,
    isActive: trip.isActive,
    archivedAt:
      trip.archivedAt?.toISOString() ?? null,
    createdAt: trip.createdAt.toISOString(),
    updatedAt: trip.updatedAt.toISOString(),
    route: {
      id: trip.route.id,
      name: trip.route.name,
      version: trip.route.version,
      isActive: trip.route.isActive,
      archivedAt:
        trip.route.archivedAt?.toISOString() ?? null,
    },
    serviceCalendar: {
      id: trip.serviceCalendar.id,
      name: trip.serviceCalendar.name,
      validFrom: formatDateOnly(
        trip.serviceCalendar.validFrom,
      ),
      validTo: formatDateOnly(
        trip.serviceCalendar.validTo,
      ),
      isActive: trip.serviceCalendar.isActive,
      archivedAt:
        trip.serviceCalendar.archivedAt?.toISOString() ??
        null,
    },
    stopTimes: trip.stopTimes.map((item) => ({
      id: item.id,
      routePointId: item.routePointId,
      sequence: item.sequence,
      stopId: item.stopId,
      stopName: item.stop.name,
      mode: item.mode,
      arrivalSeconds: item.arrivalSeconds,
      departureSeconds: item.departureSeconds,
      arrivalTime: formatServiceSeconds(
        item.arrivalSeconds,
      ),
      departureTime: formatServiceSeconds(
        item.departureSeconds,
      ),
      cumulativeDistanceMeters:
        item.cumulativeDistanceMeters,
    })),
  };
}

export function serializeSchedulePreview(
  schedule: NormalizedTripSchedule,
) {
  return {
    route: schedule.route,
    stopTimes: schedule.stopTimes.map((item) => ({
      ...item,
      arrivalTime: formatServiceSeconds(
        item.arrivalSeconds,
      ),
      departureTime: formatServiceSeconds(
        item.departureSeconds,
      ),
      isInterpolated:
        item.mode === StopTimeMode.INTERPOLATED ||
        item.mode === StopTimeMode.PASS,
    })),
  };
}
