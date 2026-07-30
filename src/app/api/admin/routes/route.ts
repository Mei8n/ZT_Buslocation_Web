import {
  Prisma,
  RoutePointKind,
} from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import { db } from "../../../../lib/db";
import {
  expandRouteSegments,
  RouteSegmentExpansionError,
  type ExpandedRouteSegmentUse,
} from "../../../../lib/routes/route-segment-expansion";

export const runtime = "nodejs";

const MAX_ROUTE_NAME_LENGTH = 200;
const MAX_ROUTE_POINTS = 20_000;
const MAX_ROUTE_SEGMENT_USES = 20_000;

type CreateRouteRequest = {
  name?: unknown;
  version?: unknown;
  points?: unknown;
  segmentUses?: unknown;
};

type RoutePointRequest = {
  pointKind?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  stopId?: unknown;
};

type RouteSegmentUseRequest = {
  routeSegmentId?: unknown;
  isReversed?: unknown;
};

type NormalizedRoutePoint = {
  sequence: number;
  pointKind: RoutePointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;
};

type SegmentRouteInput = {
  points: NormalizedRoutePoint[];
  segmentUses: ExpandedRouteSegmentUse[];
};

type NormalizationResult<T> =
  | {
      ok: true;
      value: T;
    }
  | {
      ok: false;
      response: NextResponse;
    };

function jsonError(
  error: string,
  status = 400,
  extra: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json(
    {
      error,
      ...extra,
    },
    {
      status,
    },
  );
}

function parseCoordinate(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (
    typeof value === "string" &&
    value.trim() !== ""
  ) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function parsePositiveInteger(
  value: unknown,
): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1
      ? value
      : null;
  }

  if (
    typeof value === "string" &&
    value.trim() !== ""
  ) {
    const parsed = Number(value);

    return Number.isInteger(parsed) && parsed >= 1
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

function serializeRoute(route: {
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
    latitude: { toString(): string };
    longitude: { toString(): string };
    stopId: string | null;
  }>;
  segmentUses: Array<{
    id: string;
    sequence: number;
    routeSegmentId: string;
    isReversed: boolean;
  }>;
}) {
  return {
    id: route.id,
    name: route.name,
    version: route.version,
    isActive: route.isActive,
    archivedAt:
      route.archivedAt?.toISOString() ?? null,
    createdAt: route.createdAt.toISOString(),
    updatedAt: route.updatedAt.toISOString(),
    sourceMode:
      route.segmentUses.length > 0
        ? "SEGMENTS"
        : "POINTS",
    points: route.points.map((point) => ({
      id: point.id,
      sequence: point.sequence,
      pointKind: point.pointKind,
      latitude: Number(point.latitude.toString()),
      longitude: Number(point.longitude.toString()),
      stopId: point.stopId,
    })),
    segmentUses: route.segmentUses.map((segmentUse) => ({
      id: segmentUse.id,
      sequence: segmentUse.sequence,
      routeSegmentId: segmentUse.routeSegmentId,
      isReversed: segmentUse.isReversed,
    })),
  };
}

async function normalizeDirectRoutePoints(
  value: unknown,
): Promise<
  NormalizationResult<NormalizedRoutePoint[]>
> {
  if (!Array.isArray(value)) {
    return {
      ok: false,
      response: jsonError(
        "経路点を配列で指定してください",
      ),
    };
  }

  if (
    value.length < 2 ||
    value.length > MAX_ROUTE_POINTS
  ) {
    return {
      ok: false,
      response: jsonError(
        `経路点は2点以上${MAX_ROUTE_POINTS}点以下にしてください`,
      ),
    };
  }

  const pointRequests: RoutePointRequest[] = [];

  for (
    let index = 0;
    index < value.length;
    index += 1
  ) {
    const point = value[index];

    if (
      typeof point !== "object" ||
      point === null ||
      Array.isArray(point)
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路点${index + 1}の形式が不正です`,
        ),
      };
    }

    pointRequests.push(
      point as RoutePointRequest,
    );
  }

  if (
    pointRequests[0]?.pointKind !==
      RoutePointKind.STOP ||
    pointRequests.at(-1)?.pointKind !==
      RoutePointKind.STOP
  ) {
    return {
      ok: false,
      response: jsonError(
        "経路の最初と最後は停留所にしてください",
      ),
    };
  }

  const stopIds: string[] = [];

  for (
    let index = 0;
    index < pointRequests.length;
    index += 1
  ) {
    const point = pointRequests[index];

    if (!isRoutePointKind(point.pointKind)) {
      return {
        ok: false,
        response: jsonError(
          `経路点${index + 1}の種類が不正です`,
        ),
      };
    }

    if (
      point.pointKind === RoutePointKind.STOP
    ) {
      if (
        typeof point.stopId !== "string" ||
        point.stopId.trim() === ""
      ) {
        return {
          ok: false,
          response: jsonError(
            `経路点${index + 1}には停留所IDが必要です`,
          ),
        };
      }

      stopIds.push(point.stopId.trim());
      continue;
    }

    if (
      point.stopId !== undefined &&
      point.stopId !== null &&
      point.stopId !== ""
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路点${index + 1}の${point.pointKind}には` +
            "停留所IDを指定できません",
        ),
      };
    }

    const latitude = parseCoordinate(
      point.latitude,
    );
    const longitude = parseCoordinate(
      point.longitude,
    );

    if (
      latitude === null ||
      latitude < -90 ||
      latitude > 90
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路点${index + 1}の緯度が不正です`,
        ),
      };
    }

    if (
      longitude === null ||
      longitude < -180 ||
      longitude > 180
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路点${index + 1}の経度が不正です`,
        ),
      };
    }
  }

  const uniqueStopIds = [...new Set(stopIds)];

  const stops = await db.stop.findMany({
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
  });

  if (stops.length !== uniqueStopIds.length) {
    const foundIds = new Set(
      stops.map((stop) => stop.id),
    );
    const missingIds = uniqueStopIds.filter(
      (id) => !foundIds.has(id),
    );

    return {
      ok: false,
      response: jsonError(
        "存在しない、または無効な停留所が経路に含まれています",
        400,
        {
          missingStopIds: missingIds,
        },
      ),
    };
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

  const normalizedPoints =
    pointRequests.map((point, index) => {
      const pointKind =
        point.pointKind as RoutePointKind;

      if (
        pointKind === RoutePointKind.STOP
      ) {
        const stopId = (
          point.stopId as string
        ).trim();
        const stop = stopMap.get(stopId);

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

      const latitude = parseCoordinate(
        point.latitude,
      );
      const longitude = parseCoordinate(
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
    });

  return {
    ok: true,
    value: normalizedPoints,
  };
}

async function normalizeSegmentRouteInput(
  value: unknown,
): Promise<
  NormalizationResult<SegmentRouteInput>
> {
  if (!Array.isArray(value)) {
    return {
      ok: false,
      response: jsonError(
        "経路断片の利用情報を配列で指定してください",
      ),
    };
  }

  if (
    value.length < 1 ||
    value.length > MAX_ROUTE_SEGMENT_USES
  ) {
    return {
      ok: false,
      response: jsonError(
        "経路断片は1件以上" +
          `${MAX_ROUTE_SEGMENT_USES}件以下にしてください`,
      ),
    };
  }

  const normalizedUses: ExpandedRouteSegmentUse[] =
    [];

  for (
    let index = 0;
    index < value.length;
    index += 1
  ) {
    const item = value[index];

    if (
      typeof item !== "object" ||
      item === null ||
      Array.isArray(item)
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路断片${index + 1}の形式が不正です`,
        ),
      };
    }

    const segmentUse =
      item as RouteSegmentUseRequest;

    if (
      typeof segmentUse.routeSegmentId !==
        "string" ||
      segmentUse.routeSegmentId.trim() === ""
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路断片${index + 1}には経路断片IDが必要です`,
        ),
      };
    }

    if (
      segmentUse.isReversed !== undefined &&
      typeof segmentUse.isReversed !==
        "boolean"
    ) {
      return {
        ok: false,
        response: jsonError(
          `経路断片${index + 1}のisReversedは真偽値で指定してください`,
        ),
      };
    }

    normalizedUses.push({
      sequence: index,
      routeSegmentId:
        segmentUse.routeSegmentId.trim(),
      isReversed:
        segmentUse.isReversed === true,
    });
  }

  const uniqueSegmentIds = [
    ...new Set(
      normalizedUses.map(
        (segmentUse) =>
          segmentUse.routeSegmentId,
      ),
    ),
  ];

  const segments =
    await db.routeSegment.findMany({
      where: {
        id: {
          in: uniqueSegmentIds,
        },
        isActive: true,
        archivedAt: null,
      },
      select: {
        id: true,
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
          },
        },
      },
    });

  if (
    segments.length !==
    uniqueSegmentIds.length
  ) {
    const foundIds = new Set(
      segments.map((segment) => segment.id),
    );
    const missingIds =
      uniqueSegmentIds.filter(
        (id) => !foundIds.has(id),
      );

    return {
      ok: false,
      response: jsonError(
        "存在しない、または無効な経路断片が含まれています",
        400,
        {
          missingRouteSegmentIds:
            missingIds,
        },
      ),
    };
  }

  const segmentMap = new Map(
    segments.map((segment) => [
      segment.id,
      segment,
    ]),
  );

  try {
    const expansion = expandRouteSegments(
      normalizedUses.map(
        (segmentUse) => {
          const segment =
            segmentMap.get(
              segmentUse.routeSegmentId,
            );

          if (!segment) {
            throw new Error(
              "Validated route segment was not found.",
            );
          }

          return {
            routeSegmentId:
              segmentUse.routeSegmentId,
            sequence:
              segmentUse.sequence,
            isReversed:
              segmentUse.isReversed,
            points: segment.points,
          };
        },
      ),
      {
        maxPoints: MAX_ROUTE_POINTS,
      },
    );

    return {
      ok: true,
      value: {
        points: expansion.points,
        segmentUses:
          expansion.segmentUses,
      },
    };
  } catch (error) {
    if (
      error instanceof
      RouteSegmentExpansionError
    ) {
      return {
        ok: false,
        response: jsonError(
          error.message,
          400,
          {
            code: error.code,
            details: error.details,
          },
        ),
      };
    }

    throw error;
  }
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
    url.searchParams.get("q")?.trim() ?? "";

  if (query.length > MAX_ROUTE_NAME_LENGTH) {
    return jsonError(
      "検索文字列が長すぎます",
    );
  }

  const routes = await db.route.findMany({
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
          segmentUses: true,
        },
      },
    },
  });

  return NextResponse.json({
    routes: routes.map((route) => ({
      id: route.id,
      name: route.name,
      version: route.version,
      isActive: route.isActive,
      archivedAt:
        route.archivedAt?.toISOString() ?? null,
      createdAt:
        route.createdAt.toISOString(),
      updatedAt:
        route.updatedAt.toISOString(),
      sourceMode:
        route._count.segmentUses > 0
          ? "SEGMENTS"
          : "POINTS",
      pointCount: route.points.length,
      stopPointCount: route.points.filter(
        (point) =>
          point.pointKind ===
          RoutePointKind.STOP,
      ).length,
      segmentUseCount:
        route._count.segmentUses,
    })),
  });
}

export async function POST(
  request: Request,
): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return jsonError(
      "不正なリクエストです",
      403,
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
    return jsonError(
      "リクエストの形式が不正です",
    );
  }

  if (
    typeof parsedBody !== "object" ||
    parsedBody === null ||
    Array.isArray(parsedBody)
  ) {
    return jsonError(
      "リクエストの形式が不正です",
    );
  }

  const body =
    parsedBody as CreateRouteRequest;

  const name =
    typeof body.name === "string"
      ? body.name.trim()
      : "";

  if (
    name.length < 1 ||
    name.length > MAX_ROUTE_NAME_LENGTH
  ) {
    return jsonError(
      `経路名は1文字以上${MAX_ROUTE_NAME_LENGTH}文字以下にしてください`,
    );
  }

  const version =
    body.version === undefined
      ? 1
      : parsePositiveInteger(
          body.version,
        );

  if (version === null) {
    return jsonError(
      "バージョンは1以上の整数で指定してください",
    );
  }

  const hasPoints =
    body.points !== undefined;
  const hasSegmentUses =
    body.segmentUses !== undefined;

  if (hasPoints === hasSegmentUses) {
    return jsonError(
      "pointsまたはsegmentUsesのどちらか一方だけを指定してください",
    );
  }

  let normalizedPoints:
    NormalizedRoutePoint[];
  let normalizedSegmentUses:
    ExpandedRouteSegmentUse[];
  let sourceMode:
    "POINTS" | "SEGMENTS";

  if (hasPoints) {
    const result =
      await normalizeDirectRoutePoints(
        body.points,
      );

    if (!result.ok) {
      return result.response;
    }

    normalizedPoints = result.value;
    normalizedSegmentUses = [];
    sourceMode = "POINTS";
  } else {
    const result =
      await normalizeSegmentRouteInput(
        body.segmentUses,
      );

    if (!result.ok) {
      return result.response;
    }

    normalizedPoints =
      result.value.points;
    normalizedSegmentUses =
      result.value.segmentUses;
    sourceMode = "SEGMENTS";
  }

  try {
    const createdRoute =
      await db.$transaction(
        async (transaction) => {
          const route =
            await transaction.route.create({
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
                segmentUses:
                  normalizedSegmentUses.length >
                  0
                    ? {
                        create:
                          normalizedSegmentUses,
                      }
                    : undefined,
              },
              include: {
                points: {
                  orderBy: {
                    sequence: "asc",
                  },
                },
                segmentUses: {
                  orderBy: {
                    sequence: "asc",
                  },
                },
              },
            });

          await transaction.auditLog.create({
            data: {
              userId:
                auth.session.user.id,
              action: "ROUTE_CREATED",
              entityType: "Route",
              entityId: route.id,
              afterData: {
                name: route.name,
                version: route.version,
                isActive: route.isActive,
                sourceMode,
                pointCount:
                  route.points.length,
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
                    )
                    .filter(
                      (
                        stopId,
                      ): stopId is string =>
                        stopId !== null,
                    ),
                segmentUses:
                  normalizedSegmentUses.map(
                    (segmentUse) => ({
                      sequence:
                        segmentUse.sequence,
                      routeSegmentId:
                        segmentUse
                          .routeSegmentId,
                      isReversed:
                        segmentUse
                          .isReversed,
                    }),
                  ),
              },
            },
          });

          return route;
        },
      );

    return NextResponse.json(
      {
        route:
          serializeRoute(createdRoute),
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
      return jsonError(
        "同じ名前とバージョンの経路が既に存在します",
        409,
      );
    }

    throw error;
  }
}
