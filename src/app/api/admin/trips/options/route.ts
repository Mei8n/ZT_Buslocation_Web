import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { db } from "../../../../../lib/db";

export const runtime = "nodejs";

function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export async function GET(): Promise<NextResponse> {
  const auth = await requireAdminForApi();

  if (!auth.ok) {
    return auth.response;
  }

  const [routes, serviceCalendars] = await Promise.all([
    db.route.findMany({
      where: {
        isActive: true,
        archivedAt: null,
        points: {
          some: {
            pointKind: "STOP",
          },
        },
      },
      orderBy: [
        { name: "asc" },
        { version: "desc" },
      ],
      select: {
        id: true,
        name: true,
        version: true,
        _count: {
          select: {
            points: {
              where: {
                pointKind: "STOP",
              },
            },
          },
        },
      },
    }),
    db.serviceCalendar.findMany({
      where: {
        isActive: true,
        archivedAt: null,
      },
      orderBy: [
        { validFrom: "desc" },
        { name: "asc" },
      ],
      select: {
        id: true,
        name: true,
        validFrom: true,
        validTo: true,
      },
    }),
  ]);

  return NextResponse.json({
    routes: routes.map((route) => ({
      id: route.id,
      name: route.name,
      version: route.version,
      stopCount: route._count.points,
    })),
    serviceCalendars: serviceCalendars.map(
      (calendar) => ({
        id: calendar.id,
        name: calendar.name,
        validFrom: formatDateOnly(calendar.validFrom),
        validTo: formatDateOnly(calendar.validTo),
      }),
    ),
  });
}
