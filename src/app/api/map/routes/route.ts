import { RoutePointKind } from "@prisma/client";
import { NextResponse } from "next/server";

import { requireSessionForApi } from "../../../../lib/auth/api";
import { db } from "../../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROUTE_COLORS = [
  "#d33f3f",
  "#2868a8",
  "#2b7f55",
  "#a66019",
  "#7650a8",
  "#167b80",
  "#b03774",
  "#596b22",
] as const;

type Bounds = [
  [number, number],
  [number, number],
];

function getRouteColor(routeId: string): string {
  let hash = 0;

  for (const character of routeId) {
    hash =
      (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  return ROUTE_COLORS[
    hash % ROUTE_COLORS.length
  ];
}

export async function GET(): Promise<NextResponse> {
  const auth = await requireSessionForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const routes = await db.route.findMany({
    where: {
      isActive: true,
      archivedAt: null,
    },

    orderBy: [
      {
        name: "asc",
      },
      {
        version: "desc",
      },
    ],

    select: {
      id: true,
      name: true,
      version: true,

      points: {
        orderBy: {
          sequence: "asc",
        },

        select: {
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

  let minimumLongitude = Infinity;
  let minimumLatitude = Infinity;
  let maximumLongitude = -Infinity;
  let maximumLatitude = -Infinity;

  const routeFeatures = routes
    .filter((route) => route.points.length >= 2)
    .map((route) => {
      const coordinates = route.points.map(
        (point) => {
          const longitude = Number(
            point.longitude.toString(),
          );

          const latitude = Number(
            point.latitude.toString(),
          );

          minimumLongitude = Math.min(
            minimumLongitude,
            longitude,
          );

          minimumLatitude = Math.min(
            minimumLatitude,
            latitude,
          );

          maximumLongitude = Math.max(
            maximumLongitude,
            longitude,
          );

          maximumLatitude = Math.max(
            maximumLatitude,
            latitude,
          );

          return [longitude, latitude];
        },
      );

      return {
        type: "Feature" as const,
        id: route.id,

        properties: {
          routeId: route.id,
          name: route.name,
          version: route.version,
          color: getRouteColor(route.id),
          pointCount: route.points.length,
        },

        geometry: {
          type: "LineString" as const,
          coordinates,
        },
      };
    });

  const stopFeatureMap = new Map<
    string,
    {
      type: "Feature";
      id: string;
      properties: {
        stopId: string;
        name: string;
        isEndpoint: boolean;
      };
      geometry: {
        type: "Point";
        coordinates: number[];
      };
    }
  >();

  for (const route of routes) {
    for (
      let index = 0;
      index < route.points.length;
      index += 1
    ) {
      const point = route.points[index];

      if (
        point.pointKind !== RoutePointKind.STOP ||
        !point.stopId ||
        !point.stop ||
        !point.stop.isActive ||
        point.stop.archivedAt !== null
      ) {
        continue;
      }

      const isEndpoint =
        index === 0 ||
        index === route.points.length - 1;

      const existingFeature =
        stopFeatureMap.get(point.stopId);

      if (existingFeature) {
        if (isEndpoint) {
          existingFeature.properties.isEndpoint =
            true;
        }

        continue;
      }

      stopFeatureMap.set(point.stopId, {
        type: "Feature",
        id: point.stopId,

        properties: {
          stopId: point.stopId,
          name: point.stop.name,
          isEndpoint,
        },

        geometry: {
          type: "Point",
          coordinates: [
            Number(point.longitude.toString()),
            Number(point.latitude.toString()),
          ],
        },
      });
    }
  }

  const bounds: Bounds | null =
    Number.isFinite(minimumLongitude) &&
    Number.isFinite(minimumLatitude) &&
    Number.isFinite(maximumLongitude) &&
    Number.isFinite(maximumLatitude)
      ? [
          [minimumLongitude, minimumLatitude],
          [maximumLongitude, maximumLatitude],
        ]
      : null;

  return NextResponse.json(
    {
      routeLines: {
        type: "FeatureCollection",
        features: routeFeatures,
      },

      stopPoints: {
        type: "FeatureCollection",
        features: [...stopFeatureMap.values()],
      },

      bounds,

      summary: {
        routeCount: routeFeatures.length,
        stopCount: stopFeatureMap.size,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}