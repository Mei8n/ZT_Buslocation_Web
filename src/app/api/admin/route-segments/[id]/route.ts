import {
  Prisma,
  RoutePointKind,
} from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import { db } from "../../../../../lib/db";

export const runtime = "nodejs";

const MAX_SEGMENT_NAME_LENGTH = 200;
const MAX_SEGMENT_POINTS = 20_000;

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type UpdateRouteSegmentRequest = {
  name?: unknown;
  version?: unknown;
  points?: unknown;
  isActive?: unknown;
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

type NormalizationResult =
  | {
      ok: true;
      points: NormalizedRouteSegmentPoint[];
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
      stop: {
        id: string;
        name: string;
        isActive: boolean;
        archivedAt: Date | null;
      } | null;
    }>;
    _count: {
      uses: number;
    };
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
    useCount: segment._count.uses,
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
        stop: point.stop
          ? {
              id: point.stop.id,
              name: point.stop.name,
              isActive: point.stop.isActive,
              archivedAt:
                point.stop.archivedAt
                  ?.toISOString() ?? null,
            }
          : null,
      }),
    ),
  };
}

async function normalizePoints(
  value: unknown,
): Promise<NormalizationResult> {
  if (!Array.isArray(value)) {
    return {
      ok: false,
      response: jsonError(
        "経路断片点を配列で指定してください",
      ),
    };
  }

  if (
    value.length < 2 ||
    value.length > MAX_SEGMENT_POINTS
  ) {
    return {
      ok: false,
      response: jsonError(
        "経路断片点は2点以上" +
          `${MAX_SEGMENT_POINTS}点以下にしてください`,
      ),
    };
  }

  const pointRequests:
    RouteSegmentPointRequest[] = [];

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
          `経路断片点${index + 1}` +
            "の形式が不正です",
        ),
      };
    }

    pointRequests.push(
      point as RouteSegmentPointRequest,
    );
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
          `経路断片点${index + 1}` +
            "の種類が不正です",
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
            `経路断片点${index + 1}` +
              "には停留所IDが必要です",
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
          `経路断片点${index + 1}の` +
            `${point.pointKind}には` +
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
          `経路断片点${index + 1}` +
            "の緯度が不正です",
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
          `経路断片点${index + 1}` +
            "の経度が不正です",
        ),
      };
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
    stops.length !== uniqueStopIds.length
  ) {
    const foundIds = new Set(
      stops.map((stop) => stop.id),
    );
    const missingIds = uniqueStopIds.filter(
      (id) => !foundIds.has(id),
    );

    return {
      ok: false,
      response: jsonError(
        "存在しない、または無効な" +
          "停留所が経路断片に含まれています",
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

  const points = pointRequests.map(
    (point, index) => {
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
    },
  );

  return {
    ok: true,
    points,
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

  const segment =
    await db.routeSegment.findUnique({
      where: {
        id,
      },
      include: {
        points: {
          orderBy: {
            sequence: "asc",
          },
          include: {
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
        _count: {
          select: {
            uses: true,
          },
        },
      },
    });

  if (!segment) {
    return jsonError(
      "経路断片が見つかりません",
      404,
    );
  }

  return NextResponse.json({
    routeSegment:
      serializeRouteSegment(segment),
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

  const { id } = await params;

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
    parsedBody as UpdateRouteSegmentRequest;

  const hasName =
    Object.prototype.hasOwnProperty.call(
      body,
      "name",
    );
  const hasVersion =
    Object.prototype.hasOwnProperty.call(
      body,
      "version",
    );
  const hasPoints =
    Object.prototype.hasOwnProperty.call(
      body,
      "points",
    );
  const hasIsActive =
    Object.prototype.hasOwnProperty.call(
      body,
      "isActive",
    );

  if (
    !hasName &&
    !hasVersion &&
    !hasPoints &&
    !hasIsActive
  ) {
    return jsonError(
      "更新する項目を指定してください",
    );
  }

  let requestedName: string | null = null;
  let requestedVersion: number | null = null;
  let requestedPoints:
    NormalizedRouteSegmentPoint[] | null =
    null;
  let requestedIsActive: boolean | null = null;

  if (hasName) {
    requestedName =
      typeof body.name === "string"
        ? body.name.trim()
        : "";

    if (
      requestedName.length < 1 ||
      requestedName.length >
        MAX_SEGMENT_NAME_LENGTH
    ) {
      return jsonError(
        "経路断片名は1文字以上" +
          `${MAX_SEGMENT_NAME_LENGTH}` +
          "文字以下にしてください",
      );
    }
  }

  if (hasVersion) {
    requestedVersion =
      parsePositiveInteger(body.version);

    if (requestedVersion === null) {
      return jsonError(
        "バージョンは1以上の" +
          "整数で指定してください",
      );
    }
  }

  if (hasPoints) {
    const normalization =
      await normalizePoints(body.points);

    if (!normalization.ok) {
      return normalization.response;
    }

    requestedPoints = normalization.points;
  }

  if (hasIsActive) {
    if (typeof body.isActive !== "boolean") {
      return jsonError(
        "isActiveは真偽値で指定してください",
      );
    }

    requestedIsActive = body.isActive;
  }

  const updatesContent =
    hasName || hasVersion || hasPoints;

  try {
    const result = await db.$transaction(
      async (transaction) => {
        const currentSegment =
          await transaction
            .routeSegment
            .findUnique({
              where: {
                id,
              },
              include: {
                points: {
                  orderBy: {
                    sequence: "asc",
                  },
                },
                _count: {
                  select: {
                    uses: true,
                  },
                },
              },
            });

        if (!currentSegment) {
          return {
            status: "NOT_FOUND" as const,
          };
        }

        if (
          updatesContent &&
          currentSegment._count.uses > 0
        ) {
          return {
            status: "IN_USE" as const,
          };
        }

        const nextName =
          requestedName ?? currentSegment.name;
        const nextVersion =
          requestedVersion ??
          currentSegment.version;
        const nextIsActive =
          requestedIsActive ??
          currentSegment.isActive;
        const nextArchivedAt = nextIsActive
          ? null
          : currentSegment.archivedAt ??
            new Date();

        if (requestedPoints) {
          await transaction
            .routeSegmentPoint
            .deleteMany({
              where: {
                routeSegmentId: id,
              },
            });

          await transaction
            .routeSegmentPoint
            .createMany({
              data: requestedPoints.map(
                (point) => ({
                  routeSegmentId: id,
                  ...point,
                }),
              ),
            });
        }

        await transaction.routeSegment.update({
          where: {
            id,
          },
          data: {
            name: nextName,
            version: nextVersion,
            isActive: nextIsActive,
            archivedAt: nextArchivedAt,
            updatedById:
              auth.session.user.id,
          },
        });

        const updatedSegment =
          await transaction
            .routeSegment
            .findUniqueOrThrow({
              where: {
                id,
              },
              include: {
                points: {
                  orderBy: {
                    sequence: "asc",
                  },
                  include: {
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
                _count: {
                  select: {
                    uses: true,
                  },
                },
              },
            });

        const action = !nextIsActive
          ? "ROUTE_SEGMENT_ARCHIVED"
          : currentSegment.isActive
            ? "ROUTE_SEGMENT_UPDATED"
            : "ROUTE_SEGMENT_RESTORED";

        await transaction.auditLog.create({
          data: {
            userId: auth.session.user.id,
            action,
            entityType: "RouteSegment",
            entityId: id,
            beforeData: {
              name: currentSegment.name,
              version: currentSegment.version,
              isActive:
                currentSegment.isActive,
              archivedAt:
                currentSegment.archivedAt
                  ?.toISOString() ?? null,
              pointCount:
                currentSegment.points.length,
              stopIds:
                currentSegment.points
                  .filter(
                    (point) =>
                      point.pointKind ===
                      RoutePointKind.STOP,
                  )
                  .map(
                    (point) => point.stopId,
                  ),
            },
            afterData: {
              name: updatedSegment.name,
              version:
                updatedSegment.version,
              isActive:
                updatedSegment.isActive,
              archivedAt:
                updatedSegment.archivedAt
                  ?.toISOString() ?? null,
              pointCount:
                updatedSegment.points.length,
              stopIds:
                updatedSegment.points
                  .filter(
                    (point) =>
                      point.pointKind ===
                      RoutePointKind.STOP,
                  )
                  .map(
                    (point) => point.stopId,
                  ),
            },
          },
        });

        return {
          status: "UPDATED" as const,
          segment: updatedSegment,
        };
      },
    );

    if (result.status === "NOT_FOUND") {
      return jsonError(
        "経路断片が見つかりません",
        404,
      );
    }

    if (result.status === "IN_USE") {
      return jsonError(
        "使用中の経路断片は直接編集できません。" +
          "新しいバージョンとして登録してください",
        409,
      );
    }

    return NextResponse.json({
      routeSegment:
        serializeRouteSegment(
          result.segment,
        ),
    });
  } catch (error) {
    if (
      error instanceof
        Prisma
          .PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return jsonError(
        "同じ名前とバージョンの" +
          "経路断片が既に存在します",
        409,
      );
    }

    throw error;
  }
}
