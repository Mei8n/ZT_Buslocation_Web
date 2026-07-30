import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import { db } from "../../../../lib/db";

export const runtime = "nodejs";

const MAX_STOP_NAME_LENGTH = 200;

type CreateStopRequest = {
  name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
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

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.trim() ?? "";

  if (query.length > MAX_STOP_NAME_LENGTH) {
    return NextResponse.json(
      { error: "検索文字列が長すぎます" },
      { status: 400 },
    );
  }

  const stops = await db.stop.findMany({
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
      {
        name: "asc",
      },
      {
        createdAt: "asc",
      },
    ],
    take: 500,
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

  return NextResponse.json({
    stops: stops.map(serializeStop),
  });
}

export async function POST(request: Request): Promise<NextResponse> {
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

  let body: CreateStopRequest;

  try {
    body = (await request.json()) as CreateStopRequest;
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  const name =
    typeof body.name === "string" ? body.name.trim() : "";

  const latitude = parseCoordinate(body.latitude);
  const longitude = parseCoordinate(body.longitude);

  if (
    name.length < 1 ||
    name.length > MAX_STOP_NAME_LENGTH
  ) {
    return NextResponse.json(
      {
        error: `停留所名は1文字以上${MAX_STOP_NAME_LENGTH}文字以下にしてください`,
      },
      { status: 400 },
    );
  }

  if (
    latitude === null ||
    latitude < -90 ||
    latitude > 90
  ) {
    return NextResponse.json(
      { error: "緯度は-90以上90以下で指定してください" },
      { status: 400 },
    );
  }

  if (
    longitude === null ||
    longitude < -180 ||
    longitude > 180
  ) {
    return NextResponse.json(
      { error: "経度は-180以上180以下で指定してください" },
      { status: 400 },
    );
  }

  const createdStop = await db.$transaction(
    async (transaction) => {
      const stop = await transaction.stop.create({
        data: {
          name,
          latitude,
          longitude,
          createdById: auth.session.user.id,
          updatedById: auth.session.user.id,
        },
      });

      await transaction.auditLog.create({
        data: {
          userId: auth.session.user.id,
          action: "STOP_CREATED",
          entityType: "Stop",
          entityId: stop.id,
          afterData: {
            name: stop.name,
            latitude: Number(stop.latitude.toString()),
            longitude: Number(stop.longitude.toString()),
            isActive: stop.isActive,
          },
        },
      });

      return stop;
    },
  );

  return NextResponse.json(
    {
      stop: serializeStop(createdStop),
    },
    {
      status: 201,
    },
  );
}