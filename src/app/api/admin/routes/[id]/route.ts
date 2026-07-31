import {
  Prisma,
  RoutePointKind,
} from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import { db } from "../../../../../lib/db";
import {
  expandRouteSegments,
  RouteSegmentExpansionError,
  type ExpandedRouteSegmentUse,
} from "../../../../../lib/routes/route-segment-expansion";

export const runtime = "nodejs";

const MAX_ROUTE_NAME_LENGTH = 200;
const MAX_ROUTE_POINTS = 20_000;
const MAX_ROUTE_SEGMENT_USES = 20_000;

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type UpdateRouteRequest = {
  action?: unknown;
  name?: unknown;
  version?: unknown;
  segmentUses?: unknown;
};

type RouteSegmentUseRequest = {
  routeSegmentId?: unknown;
  isReversed?: unknown;
};

type NormalizedSegmentUse = ExpandedRouteSegmentUse;

type LoadedRouteSegment = {
  id: string;
  points: Array<{
    id: string;
    sequence: number;
    pointKind: RoutePointKind;
    latitude: { toString(): string };
    longitude: { toString(): string };
    stopId: string | null;
  }>;
};

type RouteDetailRecord = {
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
    stop: {
      id: string;
      name: string;
      isActive: boolean;
      archivedAt: Date | null;
    } | null;
  }>;
  segmentUses: Array<{
    id: string;
    sequence: number;
    routeSegmentId: string;
    isReversed: boolean;
    routeSegment: {
      id: string;
      name: string;
      version: number;
      isActive: boolean;
      archivedAt: Date | null;
      points: Array<{
        id: string;
        sequence: number;
        pointKind: RoutePointKind;
        latitude: { toString(): string };
        longitude: { toString(): string };
        stopId: string | null;
        stop: {
          id: string;
          name: string;
        } | null;
      }>;
    };
  }>;
};

const routeDetailSelect = {
  id: true,
  name: true,
  version: true,
  isActive: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  points: {
    orderBy: {
      sequence: "asc" as const,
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
  segmentUses: {
    orderBy: {
      sequence: "asc" as const,
    },
    select: {
      id: true,
      sequence: true,
      routeSegmentId: true,
      isReversed: true,
      routeSegment: {
        select: {
          id: true,
          name: true,
          version: true,
          isActive: true,
          archivedAt: true,
          points: {
            orderBy: {
              sequence: "asc" as const,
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
                },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.RouteSelect;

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

function serializeRoute(route: RouteDetailRecord) {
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
      stop: point.stop
        ? {
            id: point.stop.id,
            name: point.stop.name,
            isActive: point.stop.isActive,
            archivedAt:
              point.stop.archivedAt?.toISOString() ??
              null,
          }
        : null,
    })),
    segmentUses: route.segmentUses.map(
      (segmentUse) => ({
        id: segmentUse.id,
        sequence: segmentUse.sequence,
        routeSegmentId:
          segmentUse.routeSegmentId,
        isReversed: segmentUse.isReversed,
        routeSegment: {
          id: segmentUse.routeSegment.id,
          name: segmentUse.routeSegment.name,
          version: segmentUse.routeSegment.version,
          isActive:
            segmentUse.routeSegment.isActive,
          archivedAt:
            segmentUse.routeSegment.archivedAt?.toISOString() ??
            null,
          points:
            segmentUse.routeSegment.points.map(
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
                stop: point.stop
                  ? {
                      id: point.stop.id,
                      name: point.stop.name,
                    }
                  : null,
              }),
            ),
        },
      }),
    ),
  };
}

function createRouteGeoJson(route: RouteDetailRecord) {
  return {
    type: "Feature" as const,
    id: route.id,
    properties: {
      routeId: route.id,
      name: route.name,
      version: route.version,
      isActive: route.isActive,
      pointCount: route.points.length,
    },
    geometry: {
      type: "LineString" as const,
      coordinates: route.points.map((point) => [
        Number(point.longitude.toString()),
        Number(point.latitude.toString()),
      ]),
    },
  };
}

async function normalizeSegmentUses(
  value: unknown,
): Promise<
  | {
      ok: true;
      points: Array<{
        sequence: number;
        pointKind: RoutePointKind;
        latitude: number;
        longitude: number;
        stopId: string | null;
      }>;
      segmentUses: NormalizedSegmentUse[];
    }
  | {
      ok: false;
      response: NextResponse;
    }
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

  const normalizedUses: NormalizedSegmentUse[] = [];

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
      typeof segmentUse.isReversed !== "boolean"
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

  const segments = (await db.routeSegment.findMany({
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
  })) as LoadedRouteSegment[];

  if (segments.length !== uniqueSegmentIds.length) {
    const foundIds = new Set(
      segments.map((segment) => segment.id),
    );
    const missingIds = uniqueSegmentIds.filter(
      (id) => !foundIds.has(id),
    );

    return {
      ok: false,
      response: jsonError(
        "存在しない、無効、またはアーカイブ済みの経路断片が含まれています",
        400,
        {
          missingRouteSegmentIds: missingIds,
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
      normalizedUses.map((segmentUse) => {
        const segment = segmentMap.get(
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
          sequence: segmentUse.sequence,
          isReversed: segmentUse.isReversed,
          points: segment.points,
        };
      }),
      {
        maxPoints: MAX_ROUTE_POINTS,
      },
    );

    return {
      ok: true,
      points: expansion.points,
      segmentUses: expansion.segmentUses,
    };
  } catch (error) {
    if (
      error instanceof RouteSegmentExpansionError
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
  _request: Request,
  { params }: RouteContext,
): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await params;
  const route = await db.route.findUnique({
    where: {
      id,
    },
    select: routeDetailSelect,
  });

  if (!route) {
    return jsonError(
      "経路が見つかりません",
      404,
    );
  }

  const detail = route as RouteDetailRecord;

  return NextResponse.json({
    route: serializeRoute(detail),
    geoJson: createRouteGeoJson(detail),
  });
}

export async function PATCH(
  request: Request,
  { params }: RouteContext,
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

  const body = parsedBody as UpdateRouteRequest;
  const { id } = await params;
  const currentRoute = await db.route.findUnique({
    where: {
      id,
    },
    select: routeDetailSelect,
  });

  if (!currentRoute) {
    return jsonError(
      "経路が見つかりません",
      404,
    );
  }

  const current = currentRoute as RouteDetailRecord;
  const [activeTripCount, totalTripCount] = await Promise.all([
    db.trip.count({
      where: {
        routeId: id,
        isActive: true,
        archivedAt: null,
      },
    }),
    db.trip.count({
      where: {
        routeId: id,
      },
    }),
  ]);

  if (body.action === "archive") {
    if (
      !current.isActive ||
      current.archivedAt !== null
    ) {
      return jsonError(
        "この経路は既にアーカイブされています",
        409,
      );
    }

    if (activeTripCount > 0) {
      return jsonError(
        "運行中の便で使用している経路はアーカイブできません",
        409,
      );
    }

    const archivedAt = new Date();

    const archivedRoute = await db.$transaction(
      async (transaction: Prisma.TransactionClient) => {
        const route = await transaction.route.update({
          where: {
            id,
          },
          data: {
            isActive: false,
            archivedAt,
            updatedById:
              auth.session.user.id,
          },
          select: routeDetailSelect,
        });

        const detail = route as RouteDetailRecord;

        await transaction.auditLog.create({
          data: {
            userId: auth.session.user.id,
            action: "ROUTE_ARCHIVED",
            entityType: "Route",
            entityId: id,
            beforeData: {
              name: current.name,
              version: current.version,
              isActive: current.isActive,
              archivedAt:
                current.archivedAt?.toISOString() ??
                null,
            },
            afterData: {
              name: detail.name,
              version: detail.version,
              isActive: detail.isActive,
              archivedAt:
                detail.archivedAt?.toISOString() ??
                null,
            },
          },
        });

        return detail;
      },
    );

    return NextResponse.json({
      route: serializeRoute(archivedRoute),
    });
  }

  if (body.action !== undefined) {
    return jsonError(
      "未対応の操作です",
    );
  }

  if (
    !current.isActive ||
    current.archivedAt !== null
  ) {
    return jsonError(
      "アーカイブ済みの経路は編集できません",
      409,
    );
  }

  if (current.segmentUses.length === 0) {
    return jsonError(
      "直接入力方式の経路はこの画面では編集できません",
      409,
    );
  }

  if (totalTripCount > 0) {
    return jsonError(
      "便で使用している経路は編集できません。新しいバージョンの経路を作成してください",
      409,
    );
  }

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

  const version = parsePositiveInteger(
    body.version,
  );

  if (version === null) {
    return jsonError(
      "バージョンは1以上の整数で指定してください",
    );
  }

  const normalized = await normalizeSegmentUses(
    body.segmentUses,
  );

  if (!normalized.ok) {
    return normalized.response;
  }

  try {
    const updatedRoute = await db.$transaction(
      async (transaction: Prisma.TransactionClient) => {
        await transaction.routePoint.deleteMany({
          where: {
            routeId: id,
          },
        });

        await transaction.routeSegmentUse.deleteMany({
          where: {
            routeId: id,
          },
        });

        const route = await transaction.route.update({
          where: {
            id,
          },
          data: {
            name,
            version,
            updatedById:
              auth.session.user.id,
            points: {
              create: normalized.points,
            },
            segmentUses: {
              create: normalized.segmentUses,
            },
          },
          select: routeDetailSelect,
        });

        const detail = route as RouteDetailRecord;

        await transaction.auditLog.create({
          data: {
            userId: auth.session.user.id,
            action: "ROUTE_UPDATED",
            entityType: "Route",
            entityId: id,
            beforeData: {
              name: current.name,
              version: current.version,
              sourceMode:
                current.segmentUses.length > 0
                  ? "SEGMENTS"
                  : "POINTS",
              pointCount: current.points.length,
              segmentUses:
                current.segmentUses.map(
                  (segmentUse) => ({
                    sequence:
                      segmentUse.sequence,
                    routeSegmentId:
                      segmentUse.routeSegmentId,
                    isReversed:
                      segmentUse.isReversed,
                  }),
                ),
            },
            afterData: {
              name: detail.name,
              version: detail.version,
              sourceMode: "SEGMENTS",
              pointCount: detail.points.length,
              segmentUses:
                detail.segmentUses.map(
                  (segmentUse) => ({
                    sequence:
                      segmentUse.sequence,
                    routeSegmentId:
                      segmentUse.routeSegmentId,
                    isReversed:
                      segmentUse.isReversed,
                  }),
                ),
            },
          },
        });

        return detail;
      },
    );

    return NextResponse.json({
      route: serializeRoute(updatedRoute),
      geoJson: createRouteGeoJson(updatedRoute),
    });
  } catch (error) {
    if (
      error instanceof
        Prisma.PrismaClientKnownRequestError &&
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
