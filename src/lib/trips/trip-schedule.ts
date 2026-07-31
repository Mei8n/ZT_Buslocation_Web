import {
  RoutePointKind,
  StopTimeMode,
} from "@prisma/client";

import { db } from "../db";

const MAX_SERVICE_SECONDS = 48 * 60 * 60 - 1;

export type TripStopTimeInput = {
  routePointId?: unknown;
  mode?: unknown;
  arrivalSeconds?: unknown;
  departureSeconds?: unknown;
};

export type NormalizedTripStopTime = {
  routePointId: string;
  sequence: number;
  stopId: string;
  stopName: string;
  mode: StopTimeMode;
  arrivalSeconds: number | null;
  departureSeconds: number | null;
  cumulativeDistanceMeters: number;
};

export type NormalizedTripSchedule = {
  route: {
    id: string;
    name: string;
    version: number;
  };
  stopTimes: NormalizedTripStopTime[];
};

export class TripScheduleError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "TripScheduleError";
    this.status = status;
  }
}

function isStopTimeMode(value: unknown): value is StopTimeMode {
  return (
    typeof value === "string" &&
    Object.values(StopTimeMode).includes(
      value as StopTimeMode,
    )
  );
}

export function parseServiceSeconds(
  value: unknown,
): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) &&
      value >= 0 &&
      value <= MAX_SERVICE_SECONDS
      ? value
      : null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const match = value
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);

  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? "0");

  if (
    hours > 47 ||
    minutes > 59 ||
    seconds > 59
  ) {
    return null;
  }

  return hours * 3600 + minutes * 60 + seconds;
}

export function formatServiceSeconds(
  value: number | null,
): string | null {
  if (value === null) {
    return null;
  }

  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;

  const base = `${String(hours).padStart(2, "0")}:${String(
    minutes,
  ).padStart(2, "0")}`;

  return seconds === 0
    ? base
    : `${base}:${String(seconds).padStart(2, "0")}`;
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function distanceMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  const earthRadiusMeters = 6_371_000;
  const latitudeDelta = toRadians(
    to.latitude - from.latitude,
  );
  const longitudeDelta = toRadians(
    to.longitude - from.longitude,
  );
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);

  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return (
    2 *
    earthRadiusMeters *
    Math.atan2(
      Math.sqrt(haversine),
      Math.sqrt(1 - haversine),
    )
  );
}

export async function normalizeTripSchedule(
  routeId: string,
  input: unknown,
): Promise<NormalizedTripSchedule> {
  if (!Array.isArray(input)) {
    throw new TripScheduleError(
      "停留所時刻を配列で指定してください",
    );
  }

  const route = await db.route.findFirst({
    where: {
      id: routeId,
      isActive: true,
      archivedAt: null,
    },
    select: {
      id: true,
      name: true,
      version: true,
      points: {
        orderBy: {
          sequence: "asc",
        },
        select: {
          id: true,
          sequence: true,
          pointKind: true,
          latitude: true,
          longitude: true,
          stopId: true,
          stop: {
            select: {
              id: true,
              name: true,
              isActive: true,
              archivedAt: true,
            },
          },
        },
      },
    },
  });

  if (!route) {
    throw new TripScheduleError(
      "完成経路が見つかりません",
      404,
    );
  }

  if (route.points.length < 2) {
    throw new TripScheduleError(
      "完成経路に経路点が不足しています",
      409,
    );
  }

  let cumulativeDistance = 0;
  const cumulativeByRoutePointId = new Map<string, number>();

  route.points.forEach((point, index) => {
    if (index > 0) {
      const previous = route.points[index - 1];
      cumulativeDistance += distanceMeters(
        {
          latitude: Number(previous.latitude.toString()),
          longitude: Number(previous.longitude.toString()),
        },
        {
          latitude: Number(point.latitude.toString()),
          longitude: Number(point.longitude.toString()),
        },
      );
    }

    cumulativeByRoutePointId.set(
      point.id,
      Math.round(cumulativeDistance),
    );
  });

  const routeStops = route.points.filter(
    (point) => point.pointKind === RoutePointKind.STOP,
  );

  if (routeStops.length < 2) {
    throw new TripScheduleError(
      "完成経路には停留所が2件以上必要です",
      409,
    );
  }

  if (input.length !== routeStops.length) {
    throw new TripScheduleError(
      "完成経路の停留所数と停留所時刻数が一致しません",
    );
  }

  const inputMap = new Map<string, TripStopTimeInput>();

  input.forEach((raw, index) => {
    if (
      typeof raw !== "object" ||
      raw === null ||
      Array.isArray(raw)
    ) {
      throw new TripScheduleError(
        `停留所時刻${index + 1}の形式が不正です`,
      );
    }

    const item = raw as TripStopTimeInput;

    if (
      typeof item.routePointId !== "string" ||
      item.routePointId.trim() === ""
    ) {
      throw new TripScheduleError(
        `停留所時刻${index + 1}には経路点IDが必要です`,
      );
    }

    const routePointId = item.routePointId.trim();

    if (inputMap.has(routePointId)) {
      throw new TripScheduleError(
        "同じ経路停留所が複数回指定されています",
      );
    }

    inputMap.set(routePointId, item);
  });

  const normalized = routeStops.map((point, index) => {
    if (
      !point.stopId ||
      !point.stop ||
      !point.stop.isActive ||
      point.stop.archivedAt
    ) {
      throw new TripScheduleError(
        `経路内の停留所${index + 1}が無効です`,
        409,
      );
    }

    const item = inputMap.get(point.id);

    if (!item) {
      throw new TripScheduleError(
        `経路内の停留所「${point.stop.name}」の時刻設定がありません`,
      );
    }

    if (!isStopTimeMode(item.mode)) {
      throw new TripScheduleError(
        `停留所「${point.stop.name}」の設定種別が不正です`,
      );
    }

    let arrivalSeconds: number | null = null;
    let departureSeconds: number | null = null;

    if (item.mode === StopTimeMode.TIMEPOINT) {
      arrivalSeconds = parseServiceSeconds(
        item.arrivalSeconds,
      );
      departureSeconds = parseServiceSeconds(
        item.departureSeconds,
      );

      if (
        arrivalSeconds === null ||
        departureSeconds === null
      ) {
        throw new TripScheduleError(
          `停留所「${point.stop.name}」の到着・発車時刻を00:00〜47:59:59で入力してください`,
        );
      }

      if (arrivalSeconds > departureSeconds) {
        throw new TripScheduleError(
          `停留所「${point.stop.name}」は到着時刻を発車時刻以前にしてください`,
        );
      }
    }

    return {
      routePointId: point.id,
      sequence: index,
      stopId: point.stopId,
      stopName: point.stop.name,
      mode: item.mode,
      arrivalSeconds,
      departureSeconds,
      cumulativeDistanceMeters:
        cumulativeByRoutePointId.get(point.id) ?? 0,
    } satisfies NormalizedTripStopTime;
  });

  if (
    normalized[0]?.mode !== StopTimeMode.TIMEPOINT ||
    normalized.at(-1)?.mode !== StopTimeMode.TIMEPOINT
  ) {
    throw new TripScheduleError(
      "始発停留所と終着停留所は時刻指定にしてください",
    );
  }

  const timepointIndexes = normalized
    .map((item, index) =>
      item.mode === StopTimeMode.TIMEPOINT
        ? index
        : -1,
    )
    .filter((index) => index >= 0);

  for (
    let anchorIndex = 0;
    anchorIndex < timepointIndexes.length - 1;
    anchorIndex += 1
  ) {
    const fromIndex = timepointIndexes[anchorIndex];
    const toIndex = timepointIndexes[anchorIndex + 1];
    const from = normalized[fromIndex];
    const to = normalized[toIndex];

    if (
      from.departureSeconds === null ||
      to.arrivalSeconds === null
    ) {
      throw new TripScheduleError(
        "時刻指定停留所の時刻が不足しています",
      );
    }

    if (from.departureSeconds > to.arrivalSeconds) {
      throw new TripScheduleError(
        `停留所「${from.stopName}」から「${to.stopName}」までの時刻順序が逆転しています`,
      );
    }

    const elapsed =
      to.arrivalSeconds - from.departureSeconds;
    const distance =
      to.cumulativeDistanceMeters -
      from.cumulativeDistanceMeters;
    const indexDistance = toIndex - fromIndex;

    for (
      let index = fromIndex + 1;
      index < toIndex;
      index += 1
    ) {
      const item = normalized[index];

      if (item.mode === StopTimeMode.SKIPPED) {
        continue;
      }

      const ratio =
        distance > 0
          ? (item.cumulativeDistanceMeters -
              from.cumulativeDistanceMeters) /
            distance
          : (index - fromIndex) / indexDistance;
      const interpolated = Math.round(
        from.departureSeconds + elapsed * ratio,
      );

      item.arrivalSeconds = interpolated;
      item.departureSeconds = interpolated;
    }
  }

  let previousDeparture = -1;

  for (const item of normalized) {
    if (item.mode === StopTimeMode.SKIPPED) {
      continue;
    }

    if (
      item.arrivalSeconds === null ||
      item.departureSeconds === null
    ) {
      throw new TripScheduleError(
        `停留所「${item.stopName}」を補間できませんでした`,
      );
    }

    if (item.arrivalSeconds < previousDeparture) {
      throw new TripScheduleError(
        `停留所「${item.stopName}」で時刻が逆転しています`,
      );
    }

    previousDeparture = item.departureSeconds;
  }

  return {
    route: {
      id: route.id,
      name: route.name,
      version: route.version,
    },
    stopTimes: normalized,
  };
}
