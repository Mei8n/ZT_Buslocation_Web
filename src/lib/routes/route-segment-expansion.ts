import {
  RoutePointKind,
} from "@prisma/client";

const DEFAULT_MAX_ROUTE_POINTS = 20_000;
const COORDINATE_SCALE = 10_000_000;

type CoordinateValue =
  | number
  | {
      toString(): string;
    };

export type ExpandableRouteSegmentPoint = {
  id: string;
  sequence: number;
  pointKind: RoutePointKind;
  latitude: CoordinateValue;
  longitude: CoordinateValue;
  stopId: string | null;
};

export type ExpandableRouteSegmentUse = {
  routeSegmentId: string;
  sequence: number;
  isReversed: boolean;
  points: readonly ExpandableRouteSegmentPoint[];
};

export type ExpandedRoutePoint = {
  sequence: number;
  pointKind: RoutePointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;
};

export type ExpandedRouteSegmentUse = {
  sequence: number;
  routeSegmentId: string;
  isReversed: boolean;
};

export type RouteSegmentExpansionResult = {
  points: ExpandedRoutePoint[];
  segmentUses: ExpandedRouteSegmentUse[];
};

export type RouteSegmentExpansionErrorCode =
  | "NO_SEGMENTS"
  | "INVALID_SEGMENT"
  | "DUPLICATE_SEGMENT_SEQUENCE"
  | "EMPTY_SEGMENT"
  | "DUPLICATE_POINT_SEQUENCE"
  | "INVALID_POINT"
  | "DISCONNECTED_SEGMENTS"
  | "CONFLICTING_STOPS"
  | "ROUTE_TOO_LARGE"
  | "INVALID_ROUTE_ENDPOINTS";

export class RouteSegmentExpansionError
  extends Error {
  readonly code:
    RouteSegmentExpansionErrorCode;

  readonly details:
    Readonly<Record<string, unknown>>;

  constructor(
    code: RouteSegmentExpansionErrorCode,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);

    this.name =
      "RouteSegmentExpansionError";

    this.code = code;
    this.details = details;
  }
}

type NormalizedSegmentPoint = {
  pointKind: RoutePointKind;
  latitude: number;
  longitude: number;
  stopId: string | null;

  sourceRouteSegmentId: string;
  sourcePointId: string;
  sourcePointSequence: number;
};

function parseCoordinate(
  value: CoordinateValue,
): number | null {
  const parsed =
    typeof value === "number"
      ? value
      : Number(value.toString());

  return Number.isFinite(parsed)
    ? parsed
    : null;
}

function isRoutePointKind(
  value: unknown,
): value is RoutePointKind {
  return (
    typeof value === "string" &&
    Object.values(
      RoutePointKind,
    ).includes(
      value as RoutePointKind,
    )
  );
}

function coordinateKey(
  value: number,
): number {
  return Math.round(
    value * COORDINATE_SCALE,
  );
}

function hasSameCoordinates(
  left: NormalizedSegmentPoint,
  right: NormalizedSegmentPoint,
): boolean {
  return (
    coordinateKey(left.latitude) ===
      coordinateKey(right.latitude) &&
    coordinateKey(left.longitude) ===
      coordinateKey(right.longitude)
  );
}

function pointKindPriority(
  pointKind: RoutePointKind,
): number {
  switch (pointKind) {
    case RoutePointKind.STOP:
      return 3;

    case RoutePointKind.WAYPOINT:
      return 2;

    case RoutePointKind.SHAPE:
      return 1;
  }
}

function mergeJunctionPoints(
  left: NormalizedSegmentPoint,
  right: NormalizedSegmentPoint,
  leftSegmentId: string,
  rightSegmentId: string,
): NormalizedSegmentPoint {
  if (
    left.stopId !== null &&
    right.stopId !== null &&
    left.stopId !== right.stopId
  ) {
    throw new RouteSegmentExpansionError(
      "CONFLICTING_STOPS",
      "接続点に異なる停留所が指定されています",
      {
        leftSegmentId,
        rightSegmentId,
        leftStopId: left.stopId,
        rightStopId: right.stopId,
      },
    );
  }

  const stopId =
    left.stopId ?? right.stopId;

  const pointKind =
    stopId !== null
      ? RoutePointKind.STOP
      : pointKindPriority(
            left.pointKind,
          ) >=
          pointKindPriority(
            right.pointKind,
          )
        ? left.pointKind
        : right.pointKind;

  return {
    ...left,
    pointKind,
    stopId,
  };
}

function normalizePoint(
  point: ExpandableRouteSegmentPoint,
  routeSegmentId: string,
): NormalizedSegmentPoint {
  if (
    !isRoutePointKind(
      point.pointKind,
    )
  ) {
    throw new RouteSegmentExpansionError(
      "INVALID_POINT",
      "経路断片点の種類が不正です",
      {
        routeSegmentId,
        pointId: point.id,
        pointKind: point.pointKind,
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
    throw new RouteSegmentExpansionError(
      "INVALID_POINT",
      "経路断片点の緯度が不正です",
      {
        routeSegmentId,
        pointId: point.id,
        latitude: point.latitude.toString(),
      },
    );
  }

  if (
    longitude === null ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new RouteSegmentExpansionError(
      "INVALID_POINT",
      "経路断片点の経度が不正です",
      {
        routeSegmentId,
        pointId: point.id,
        longitude:
          point.longitude.toString(),
      },
    );
  }

  const normalizedStopId =
    typeof point.stopId === "string" &&
    point.stopId.trim() !== ""
      ? point.stopId.trim()
      : null;

  if (
    point.pointKind ===
      RoutePointKind.STOP &&
    normalizedStopId === null
  ) {
    throw new RouteSegmentExpansionError(
      "INVALID_POINT",
      "STOP点には停留所IDが必要です",
      {
        routeSegmentId,
        pointId: point.id,
      },
    );
  }

  if (
    point.pointKind !==
      RoutePointKind.STOP &&
    normalizedStopId !== null
  ) {
    throw new RouteSegmentExpansionError(
      "INVALID_POINT",
      "STOP以外の点には停留所IDを指定できません",
      {
        routeSegmentId,
        pointId: point.id,
        pointKind: point.pointKind,
        stopId: normalizedStopId,
      },
    );
  }

  return {
    pointKind: point.pointKind,
    latitude,
    longitude,
    stopId: normalizedStopId,

    sourceRouteSegmentId:
      routeSegmentId,

    sourcePointId: point.id,
    sourcePointSequence:
      point.sequence,
  };
}

function orderSegmentPoints(
  segmentUse:
    ExpandableRouteSegmentUse,
): NormalizedSegmentPoint[] {
  if (
    segmentUse.routeSegmentId
      .trim() === ""
  ) {
    throw new RouteSegmentExpansionError(
      "INVALID_SEGMENT",
      "経路断片IDが空です",
      {
        sequence:
          segmentUse.sequence,
      },
    );
  }

  if (
    segmentUse.points.length < 2
  ) {
    throw new RouteSegmentExpansionError(
      "EMPTY_SEGMENT",
      "経路断片には2点以上必要です",
      {
        routeSegmentId:
          segmentUse.routeSegmentId,
        pointCount:
          segmentUse.points.length,
      },
    );
  }

  const orderedPoints = [
    ...segmentUse.points,
  ].sort(
    (left, right) =>
      left.sequence -
      right.sequence,
  );

  const pointSequences = new Set<
    number
  >();

  for (const point of orderedPoints) {
    if (
      pointSequences.has(
        point.sequence,
      )
    ) {
      throw new RouteSegmentExpansionError(
        "DUPLICATE_POINT_SEQUENCE",
        "経路断片内の点順序が重複しています",
        {
          routeSegmentId:
            segmentUse.routeSegmentId,

          pointSequence:
            point.sequence,
        },
      );
    }

    pointSequences.add(
      point.sequence,
    );
  }

  const normalizedPoints =
    orderedPoints.map((point) =>
      normalizePoint(
        point,
        segmentUse.routeSegmentId,
      ),
    );

  return segmentUse.isReversed
    ? normalizedPoints.reverse()
    : normalizedPoints;
}

function validateRouteEndpoints(
  points:
    readonly NormalizedSegmentPoint[],
): void {
  const firstPoint = points[0];
  const lastPoint =
    points.at(-1);

  if (
    !firstPoint ||
    !lastPoint ||
    firstPoint.pointKind !==
      RoutePointKind.STOP ||
    firstPoint.stopId === null ||
    lastPoint.pointKind !==
      RoutePointKind.STOP ||
    lastPoint.stopId === null
  ) {
    throw new RouteSegmentExpansionError(
      "INVALID_ROUTE_ENDPOINTS",
      "展開後の経路の最初と最後は停留所にしてください",
      {
        firstPointKind:
          firstPoint?.pointKind ??
          null,

        firstStopId:
          firstPoint?.stopId ??
          null,

        lastPointKind:
          lastPoint?.pointKind ??
          null,

        lastStopId:
          lastPoint?.stopId ??
          null,
      },
    );
  }
}

export function expandRouteSegments(
  segmentUses:
    readonly ExpandableRouteSegmentUse[],

  options: {
    maxPoints?: number;
  } = {},
): RouteSegmentExpansionResult {
  const maxPoints =
    options.maxPoints ??
    DEFAULT_MAX_ROUTE_POINTS;

  if (
    !Number.isInteger(maxPoints) ||
    maxPoints < 2
  ) {
    throw new RangeError(
      "maxPointsは2以上の整数にしてください",
    );
  }

  if (
    segmentUses.length === 0
  ) {
    throw new RouteSegmentExpansionError(
      "NO_SEGMENTS",
      "経路断片が指定されていません",
    );
  }

  const orderedUses = [
    ...segmentUses,
  ].sort(
    (left, right) =>
      left.sequence -
      right.sequence,
  );

  const useSequences = new Set<
    number
  >();

  for (const segmentUse of orderedUses) {
    if (
      useSequences.has(
        segmentUse.sequence,
      )
    ) {
      throw new RouteSegmentExpansionError(
        "DUPLICATE_SEGMENT_SEQUENCE",
        "経路断片の利用順序が重複しています",
        {
          sequence:
            segmentUse.sequence,
        },
      );
    }

    useSequences.add(
      segmentUse.sequence,
    );
  }

  const expandedPoints:
    NormalizedSegmentPoint[] = [];

  for (
    let useIndex = 0;
    useIndex < orderedUses.length;
    useIndex += 1
  ) {
    const segmentUse =
      orderedUses[useIndex];

    const points =
      orderSegmentPoints(
        segmentUse,
      );

    if (
      expandedPoints.length === 0
    ) {
      expandedPoints.push(
        ...points,
      );
    } else {
      const previousUse =
        orderedUses[useIndex - 1];

      const previousLastPoint =
        expandedPoints[
          expandedPoints.length - 1
        ];

      const currentFirstPoint =
        points[0];

      if (
        !hasSameCoordinates(
          previousLastPoint,
          currentFirstPoint,
        )
      ) {
        throw new RouteSegmentExpansionError(
          "DISCONNECTED_SEGMENTS",
          "経路断片同士の接続座標が一致しません",
          {
            leftSegmentId:
              previousUse
                .routeSegmentId,

            rightSegmentId:
              segmentUse
                .routeSegmentId,

            leftLatitude:
              previousLastPoint
                .latitude,

            leftLongitude:
              previousLastPoint
                .longitude,

            rightLatitude:
              currentFirstPoint
                .latitude,

            rightLongitude:
              currentFirstPoint
                .longitude,
          },
        );
      }

      expandedPoints[
        expandedPoints.length - 1
      ] = mergeJunctionPoints(
        previousLastPoint,
        currentFirstPoint,

        previousUse.routeSegmentId,
        segmentUse.routeSegmentId,
      );

      expandedPoints.push(
        ...points.slice(1),
      );
    }

    if (
      expandedPoints.length >
      maxPoints
    ) {
      throw new RouteSegmentExpansionError(
        "ROUTE_TOO_LARGE",
        "展開後の経路点数が上限を超えています",
        {
          pointCount:
            expandedPoints.length,
          maxPoints,
        },
      );
    }
  }

  validateRouteEndpoints(
    expandedPoints,
  );

  return {
    points: expandedPoints.map(
      (point, sequence) => ({
        sequence,
        pointKind:
          point.pointKind,
        latitude:
          point.latitude,
        longitude:
          point.longitude,
        stopId: point.stopId,
      }),
    ),

    segmentUses:
      orderedUses.map(
        (segmentUse, sequence) => ({
          sequence,

          routeSegmentId:
            segmentUse.routeSegmentId,

          isReversed:
            segmentUse.isReversed,
        }),
      ),
  };
}