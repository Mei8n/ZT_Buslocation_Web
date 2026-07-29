import { RoutePointKind } from "@prisma/client";
import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { db } from "../../../../../lib/db";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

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
    stop: {
      id: string;
      name: string;
      isActive: boolean;
      archivedAt: Date | null;
    } | null;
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
  };
}

function createRouteGeoJson(route: {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  points: Array<{
    sequence: number;
    pointKind: RoutePointKind;
    latitude: { toString(): string };
    longitude: { toString(): string };
    stopId: string | null;
  }>;
}) {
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

    select: {
      id: true,
      name: true,
      version: true,
      isActive: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,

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
    return NextResponse.json(
      {
        error: "経路が見つかりません。",
      },
      {
        status: 404,
      },
    );
  }

  return NextResponse.json({
    route: serializeRoute(route),
    geoJson: createRouteGeoJson(route),
  });
}