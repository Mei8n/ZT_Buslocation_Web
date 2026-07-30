import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import { db } from "../../../../../lib/db";

export const runtime = "nodejs";

const MAX_STOP_NAME_LENGTH = 200;

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type UpdateStopRequest = {
  name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  isActive?: unknown;
};

function parseCoordinate(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function serializeStop(stop: {
  id: string;
  name: string;
  latitude: { toString(): string };
  longitude: { toString(): string };
  isActive: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: {
    routePoints: number;
    routeSegmentPoints: number;
  };
}) {
  return {
    id: stop.id,
    name: stop.name,
    latitude: Number(stop.latitude.toString()),
    longitude: Number(stop.longitude.toString()),
    isActive: stop.isActive,
    archivedAt: stop.archivedAt?.toISOString() ?? null,
    createdAt: stop.createdAt.toISOString(),
    updatedAt: stop.updatedAt.toISOString(),
    routePointCount: stop._count?.routePoints ?? 0,
    routeSegmentPointCount:
      stop._count?.routeSegmentPoints ?? 0,
    useCount:
      (stop._count?.routePoints ?? 0) +
      (stop._count?.routeSegmentPoints ?? 0),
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

  const stop = await db.stop.findUnique({
    where: {
      id,
    },
    select: {
      id: true,
      name: true,
      latitude: true,
      longitude: true,
      isActive: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          routePoints: true,
          routeSegmentPoints: true,
        },
      },
    },
  });

  if (!stop) {
    return NextResponse.json(
      { error: "停留所が見つかりません" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    stop: serializeStop(stop),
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

  let parsedBody: unknown;

  try {
    parsedBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  if (
    typeof parsedBody !== "object" ||
    parsedBody === null ||
    Array.isArray(parsedBody)
  ) {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  const body = parsedBody as UpdateStopRequest;

  const hasName = Object.prototype.hasOwnProperty.call(
    body,
    "name",
  );

  const hasLatitude = Object.prototype.hasOwnProperty.call(
    body,
    "latitude",
  );

  const hasLongitude = Object.prototype.hasOwnProperty.call(
    body,
    "longitude",
  );

  const hasIsActive = Object.prototype.hasOwnProperty.call(
    body,
    "isActive",
  );

  if (
    !hasName &&
    !hasLatitude &&
    !hasLongitude &&
    !hasIsActive
  ) {
    return NextResponse.json(
      { error: "更新する項目を指定してください" },
      { status: 400 },
    );
  }

  let requestedName: string | null = null;
  let requestedLatitude: number | null = null;
  let requestedLongitude: number | null = null;
  let requestedIsActive: boolean | null = null;

  if (hasName) {
    requestedName =
      typeof body.name === "string"
        ? body.name.trim()
        : "";

    if (
      requestedName.length < 1 ||
      requestedName.length > MAX_STOP_NAME_LENGTH
    ) {
      return NextResponse.json(
        {
          error:
            `停留所名は1文字以上` +
            `${MAX_STOP_NAME_LENGTH}文字以下にしてください`,
        },
        { status: 400 },
      );
    }
  }

  if (hasLatitude) {
    requestedLatitude = parseCoordinate(body.latitude);

    if (
      requestedLatitude === null ||
      requestedLatitude < -90 ||
      requestedLatitude > 90
    ) {
      return NextResponse.json(
        {
          error:
            "緯度は-90以上90以下で指定してください",
        },
        { status: 400 },
      );
    }
  }

  if (hasLongitude) {
    requestedLongitude = parseCoordinate(
      body.longitude,
    );

    if (
      requestedLongitude === null ||
      requestedLongitude < -180 ||
      requestedLongitude > 180
    ) {
      return NextResponse.json(
        {
          error:
            "経度は-180以上180以下で指定してください",
        },
        { status: 400 },
      );
    }
  }

  if (hasIsActive) {
    if (typeof body.isActive !== "boolean") {
      return NextResponse.json(
        {
          error:
            "isActiveは真偽値で指定してください",
        },
        { status: 400 },
      );
    }

    requestedIsActive = body.isActive;
  }

  const currentStopForProtection =
    await db.stop.findUnique({
      where: {
        id,
      },
      select: {
        latitude: true,
        longitude: true,
        isActive: true,
        _count: {
          select: {
            routePoints: true,
            routeSegmentPoints: true,
          },
        },
      },
    });

  if (!currentStopForProtection) {
    return NextResponse.json(
      { error: "停留所が見つかりません" },
      { status: 404 },
    );
  }

  const currentLatitude = Number(
    currentStopForProtection.latitude.toString(),
  );
  const currentLongitude = Number(
    currentStopForProtection.longitude.toString(),
  );
  const routePointCount =
    currentStopForProtection._count.routePoints;
  const routeSegmentPointCount =
    currentStopForProtection._count.routeSegmentPoints;
  const useCount =
    routePointCount + routeSegmentPointCount;
  const changesCoordinates =
    (requestedLatitude !== null &&
      requestedLatitude !== currentLatitude) ||
    (requestedLongitude !== null &&
      requestedLongitude !== currentLongitude);
  const archivesStop =
    requestedIsActive === false &&
    currentStopForProtection.isActive;

  if (
    useCount > 0 &&
    (changesCoordinates || archivesStop)
  ) {
    return NextResponse.json(
      {
        error:
          "使用中の停留所は座標変更またはアーカイブできません。参照している経路点を先に整理してください。",
        routePointCount,
        routeSegmentPointCount,
        useCount,
      },
      { status: 409 },
    );
  }

  const result = await db.$transaction(
    async (transaction) => {
      const currentStop =
        await transaction.stop.findUnique({
          where: {
            id,
          },
        });

      if (!currentStop) {
        return null;
      }

      const nextName =
        requestedName ?? currentStop.name;

      const nextLatitude =
        requestedLatitude ??
        Number(currentStop.latitude.toString());

      const nextLongitude =
        requestedLongitude ??
        Number(currentStop.longitude.toString());

      const nextIsActive =
        requestedIsActive ?? currentStop.isActive;

      const nextArchivedAt = nextIsActive
        ? null
        : currentStop.archivedAt ?? new Date();

      const updatedStop =
        await transaction.stop.update({
          where: {
            id,
          },
          data: {
            name: nextName,
            latitude: nextLatitude,
            longitude: nextLongitude,
            isActive: nextIsActive,
            archivedAt: nextArchivedAt,
            updatedById: auth.session.user.id,
          },
        });

      await transaction.auditLog.create({
        data: {
          userId: auth.session.user.id,
          action:
            !currentStop.isActive && nextIsActive
              ? "STOP_RESTORED"
              : nextIsActive
                ? "STOP_UPDATED"
                : "STOP_ARCHIVED",
          entityType: "Stop",
          entityId: updatedStop.id,
          beforeData: {
            name: currentStop.name,
            latitude: Number(
              currentStop.latitude.toString(),
            ),
            longitude: Number(
              currentStop.longitude.toString(),
            ),
            isActive: currentStop.isActive,
            archivedAt:
              currentStop.archivedAt?.toISOString() ??
              null,
          },
          afterData: {
            name: updatedStop.name,
            latitude: Number(
              updatedStop.latitude.toString(),
            ),
            longitude: Number(
              updatedStop.longitude.toString(),
            ),
            isActive: updatedStop.isActive,
            archivedAt:
              updatedStop.archivedAt?.toISOString() ??
              null,
          },
        },
      });

      return updatedStop;
    },
  );

  if (!result) {
    return NextResponse.json(
      { error: "停留所が見つかりません" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    stop: serializeStop(result),
  });
}