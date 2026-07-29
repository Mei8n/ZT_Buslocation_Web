import {
  Prisma,
  RoutePointKind,
} from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import { db } from "../../../../lib/db";

export const runtime = "nodejs";

const MAX_SEGMENT_NAME_LENGTH = 200;
const MAX_SEGMENT_POINTS = 20_000;

type CreateRouteSegmentRequest = {
  name?: unknown;
  version?: unknown;
  points?: unknown;
};

type RouteSegmentPointRequest = {
  pointKind?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  stopId?: unknown;
};

type NormalizedRouteSegmentPoint = {
  sequence: number;
  pointKind: RoutePointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;
};

function parseCoordinate(
  value: unknown,
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value)
      ? value
      : null;
  }

  if (
    typeof value === "string" &&
    value.trim() !== ""
  ) {
    const parsed = Number(value);

    return Number.isFinite(parsed)
      ? parsed
      : null;
  }

  return null;
}

function parsePositiveInteger(
  value: unknown,
): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) &&
      value >= 1
      ? value
      : null;
  }

  if (
    typeof value === "string" &&
    value.trim() !== ""
  ) {
    const parsed = Number(value);

    return Number.isInteger(parsed) &&
      parsed >= 1
      ? parsed
      : null;
  }

  return null;
}

function isRoutePointKind(
  value: unknown,
): value is RoutePointKind {
  return (
    typeof value === "string" &&
    Object.values(RoutePointKind).includes(
      value as RoutePointKind,
    )
  );
}

function serializeRouteSegment(
  segment: {
    id: string;
    name: string;
    version: number;
    isActive: boolean;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    points: Array<{
      id: string;
      sequence: number;
      pointKind: RoutePointKind;
      latitude: {
        toString(): string;
      };
      longitude: {
        toString(): string;
      };
      stopId: string | null;
    }>;
  },
) {
  return {
    id: segment.id,
    name: segment.name,
    version: segment.version,
    isActive: segment.isActive,

    archivedAt:
      segment.archivedAt?.toISOString() ??
      null,

    createdAt:
      segment.createdAt.toISOString(),

    updatedAt:
      segment.updatedAt.toISOString(),

    points: segment.points.map(
      (point) => ({
        id: point.id,
        sequence: point.sequence,
        pointKind: point.pointKind,

        latitude: Number(
          point.latitude.toString(),
        ),

        longitude: Number(
          point.longitude.toString(),
        ),

        stopId: point.stopId,
      }),
    ),
  };
}

export async function GET(
  request: Request,
): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);

  const query =
    url.searchParams.get("q")?.trim() ??
    "";

  if (
    query.length >
    MAX_SEGMENT_NAME_LENGTH
  ) {
    return NextResponse.json(
      {
        error: "検索文字列が長すぎます",
      },
      {
        status: 400,
      },
    );
  }

  const segments =
    await db.routeSegment.findMany({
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
          version: "desc",
        },
      ],

      take: 500,

      select: {
        id: true,
        name: true,
        version: true,
        isActive: true,
        archivedAt: true,
        createdAt: true,
        updatedAt: true,

        points: {
          select: {
            pointKind: true,
          },
        },

        _count: {
          select: {
            uses: true,
          },
        },
      },
    });

  return NextResponse.json({
    routeSegments: segments.map(
      (segment) => ({
        id: segment.id,
        name: segment.name,
        version: segment.version,
        isActive: segment.isActive,

        archivedAt:
          segment.archivedAt
            ?.toISOString() ?? null,

        createdAt:
          segment.createdAt.toISOString(),

        updatedAt:
          segment.updatedAt.toISOString(),

        pointCount:
          segment.points.length,

        stopPointCount:
          segment.points.filter(
            (point) =>
              point.pointKind ===
              RoutePointKind.STOP,
          ).length,

        useCount:
          segment._count.uses,
      }),
    ),
  });
}

export async function POST(
  request: Request,
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      {
        error: "不正なリクエストです",
      },
      {
        status: 403,
      },
    );
  }

  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  let parsedBody: unknown;

  try {
    parsedBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        error:
          "リクエストの形式が不正です",
      },
      {
        status: 400,
      },
    );
  }

  if (
    typeof parsedBody !== "object" ||
    parsedBody === null ||
    Array.isArray(parsedBody)
  ) {
    return NextResponse.json(
      {
        error:
          "リクエストの形式が不正です",
      },
      {
        status: 400,
      },
    );
  }

  const body =
    parsedBody as CreateRouteSegmentRequest;

  const name =
    typeof body.name === "string"
      ? body.name.trim()
      : "";

  if (
    name.length < 1 ||
    name.length >
      MAX_SEGMENT_NAME_LENGTH
  ) {
    return NextResponse.json(
      {
        error:
          "経路断片名は1文字以上" +
          `${MAX_SEGMENT_NAME_LENGTH}` +
          "文字以下にしてください",
      },
      {
        status: 400,
      },
    );
  }

  const version =
    body.version === undefined
      ? 1
      : parsePositiveInteger(
          body.version,
        );

  if (version === null) {
    return NextResponse.json(
      {
        error:
          "バージョンは1以上の" +
          "整数で指定してください",
      },
      {
        status: 400,
      },
    );
  }

  if (!Array.isArray(body.points)) {
    return NextResponse.json(
      {
        error:
          "経路断片点を配列で" +
          "指定してください",
      },
      {
        status: 400,
      },
    );
  }

  if (
    body.points.length < 2 ||
    body.points.length >
      MAX_SEGMENT_POINTS
  ) {
    return NextResponse.json(
      {
        error:
          "経路断片点は2点以上" +
          `${MAX_SEGMENT_POINTS}` +
          "点以下にしてください",
      },
      {
        status: 400,
      },
    );
  }

  const pointRequests:
    RouteSegmentPointRequest[] = [];

  for (
    let index = 0;
    index < body.points.length;
    index += 1
  ) {
    const value = body.points[index];

    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return NextResponse.json(
        {
          error:
            `経路断片点${index + 1}` +
            "の形式が不正です",
        },
        {
          status: 400,
        },
      );
    }

    pointRequests.push(
      value as RouteSegmentPointRequest,
    );
  }

  const stopIds: string[] = [];

  for (
    let index = 0;
    index < pointRequests.length;
    index += 1
  ) {
    const point =
      pointRequests[index];

    if (
      !isRoutePointKind(
        point.pointKind,
      )
    ) {
      return NextResponse.json(
        {
          error:
            `経路断片点${index + 1}` +
            "の種類が不正です",
        },
        {
          status: 400,
        },
      );
    }

    if (
      point.pointKind ===
      RoutePointKind.STOP
    ) {
      if (
        typeof point.stopId !==
          "string" ||
        point.stopId.trim() === ""
      ) {
        return NextResponse.json(
          {
            error:
              `経路断片点${index + 1}` +
              "には停留所IDが必要です",
          },
          {
            status: 400,
          },
        );
      }

      stopIds.push(
        point.stopId.trim(),
      );

      continue;
    }

    if (
      point.stopId !== undefined &&
      point.stopId !== null &&
      point.stopId !== ""
    ) {
      return NextResponse.json(
        {
          error:
            `経路断片点${index + 1}の` +
            `${point.pointKind}には` +
            "停留所IDを指定できません",
        },
        {
          status: 400,
        },
      );
    }

    const latitude =
      parseCoordinate(
        point.latitude,
      );

    const longitude =
      parseCoordinate(
        point.longitude,
      );

    if (
      latitude === null ||
      latitude < -90 ||
      latitude > 90
    ) {
      return NextResponse.json(
        {
          error:
            `経路断片点${index + 1}` +
            "の緯度が不正です",
        },
        {
          status: 400,
        },
      );
    }

    if (
      longitude === null ||
      longitude < -180 ||
      longitude > 180
    ) {
      return NextResponse.json(
        {
          error:
            `経路断片点${index + 1}` +
            "の経度が不正です",
        },
        {
          status: 400,
        },
      );
    }
  }

  const uniqueStopIds = [
    ...new Set(stopIds),
  ];

  const stops =
    uniqueStopIds.length > 0
      ? await db.stop.findMany({
          where: {
            id: {
              in: uniqueStopIds,
            },

            isActive: true,
            archivedAt: null,
          },

          select: {
            id: true,
            latitude: true,
            longitude: true,
          },
        })
      : [];

  if (
    stops.length !==
    uniqueStopIds.length
  ) {
    const foundIds = new Set(
      stops.map((stop) => stop.id),
    );

    const missingIds =
      uniqueStopIds.filter(
        (id) => !foundIds.has(id),
      );

    return NextResponse.json(
      {
        error:
          "存在しない、または無効な" +
          "停留所が経路断片に" +
          "含まれています",

        missingStopIds: missingIds,
      },
      {
        status: 400,
      },
    );
  }

  const stopMap = new Map(
    stops.map((stop) => [
      stop.id,
      {
        latitude: Number(
          stop.latitude.toString(),
        ),

        longitude: Number(
          stop.longitude.toString(),
        ),
      },
    ]),
  );

  const normalizedPoints:
    NormalizedRouteSegmentPoint[] =
    pointRequests.map(
      (point, index) => {
        const pointKind =
          point.pointKind as
            RoutePointKind;

        if (
          pointKind ===
          RoutePointKind.STOP
        ) {
          const stopId = (
            point.stopId as string
          ).trim();

          const stop =
            stopMap.get(stopId);

          if (!stop) {
            throw new Error(
              "Validated stop was not found.",
            );
          }

          return {
            sequence: index,
            pointKind,
            latitude: stop.latitude,
            longitude: stop.longitude,
            stopId,
          };
        }

        const latitude =
          parseCoordinate(
            point.latitude,
          );

        const longitude =
          parseCoordinate(
            point.longitude,
          );

        if (
          latitude === null ||
          longitude === null
        ) {
          throw new Error(
            "Validated coordinate was not found.",
          );
        }

        return {
          sequence: index,
          pointKind,
          latitude,
          longitude,
          stopId: null,
        };
      },
    );

  try {
    const createdSegment =
      await db.$transaction(
        async (transaction) => {
          const segment =
            await transaction
              .routeSegment
              .create({
                data: {
                  name,
                  version,

                  createdById:
                    auth.session.user.id,

                  updatedById:
                    auth.session.user.id,

                  points: {
                    create:
                      normalizedPoints,
                  },
                },

                include: {
                  points: {
                    orderBy: {
                      sequence: "asc",
                    },
                  },
                },
              });

          await transaction.auditLog.create(
            {
              data: {
                userId:
                  auth.session.user.id,

                action:
                  "ROUTE_SEGMENT_CREATED",

                entityType:
                  "RouteSegment",

                entityId:
                  segment.id,

                afterData: {
                  name:
                    segment.name,

                  version:
                    segment.version,

                  isActive:
                    segment.isActive,

                  pointCount:
                    segment.points.length,

                  stopIds:
                    normalizedPoints
                      .filter(
                        (point) =>
                          point.pointKind ===
                          RoutePointKind.STOP,
                      )
                      .map(
                        (point) =>
                          point.stopId,
                      ),
                },
              },
            },
          );

          return segment;
        },
      );

    return NextResponse.json(
      {
        routeSegment:
          serializeRouteSegment(
            createdSegment,
          ),
      },
      {
        status: 201,
      },
    );
  } catch (error) {
    if (
      error instanceof
        Prisma
          .PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          error:
            "同じ名前とバージョンの" +
            "経路断片が既に存在します",
        },
        {
          status: 409,
        },
      );
    }

    throw error;
  }
}