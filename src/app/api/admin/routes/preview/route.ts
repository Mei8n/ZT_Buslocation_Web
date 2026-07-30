import {
  RoutePointKind,
} from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import { db } from "../../../../../lib/db";
import {
  expandRouteSegments,
  RouteSegmentExpansionError,
} from "../../../../../lib/routes/route-segment-expansion";

export const runtime = "nodejs";

const MAX_ROUTE_POINTS = 20_000;
const MAX_ROUTE_SEGMENT_USES = 20_000;

type PreviewRouteRequest = {
  segmentUses?: unknown;
};

type RouteSegmentUseRequest = {
  routeSegmentId?: unknown;
  isReversed?: unknown;
};

type NormalizedSegmentUse = {
  sequence: number;
  routeSegmentId: string;
  isReversed: boolean;
};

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

  const body = parsedBody as PreviewRouteRequest;

  if (!Array.isArray(body.segmentUses)) {
    return jsonError(
      "経路断片の利用情報を配列で指定してください",
    );
  }

  if (
    body.segmentUses.length < 1 ||
    body.segmentUses.length >
      MAX_ROUTE_SEGMENT_USES
  ) {
    return jsonError(
      "経路断片は1件以上" +
        `${MAX_ROUTE_SEGMENT_USES}件以下にしてください`,
    );
  }

  const normalizedUses: NormalizedSegmentUse[] = [];

  for (
    let index = 0;
    index < body.segmentUses.length;
    index += 1
  ) {
    const value = body.segmentUses[index];

    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      return jsonError(
        `経路断片${index + 1}の形式が不正です`,
      );
    }

    const segmentUse =
      value as RouteSegmentUseRequest;

    if (
      typeof segmentUse.routeSegmentId !==
        "string" ||
      segmentUse.routeSegmentId.trim() === ""
    ) {
      return jsonError(
        `経路断片${index + 1}には経路断片IDが必要です`,
      );
    }

    if (
      segmentUse.isReversed !== undefined &&
      typeof segmentUse.isReversed !== "boolean"
    ) {
      return jsonError(
        `経路断片${index + 1}のisReversedは真偽値で指定してください`,
      );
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

  const segments: LoadedRouteSegment[] =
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

    return jsonError(
      "存在しない、または無効な経路断片が含まれています",
      400,
      {
        missingRouteSegmentIds: missingIds,
      },
    );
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
          isReversed:
            segmentUse.isReversed,
          points: segment.points,
        };
      }),
      {
        maxPoints: MAX_ROUTE_POINTS,
      },
    );

    return NextResponse.json({
      preview: {
        points: expansion.points,
        segmentUses: expansion.segmentUses,
        pointCount: expansion.points.length,
        stopPointCount:
          expansion.points.filter(
            (point) =>
              point.pointKind ===
              RoutePointKind.STOP,
          ).length,
      },
    });
  } catch (error) {
    if (
      error instanceof
      RouteSegmentExpansionError
    ) {
      return jsonError(
        error.message,
        400,
        {
          code: error.code,
          details: error.details,
        },
      );
    }

    throw error;
  }
}
