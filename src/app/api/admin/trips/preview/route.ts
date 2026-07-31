import { NextResponse } from "next/server";

import { requireAdminForApi } from "../../../../../lib/auth/api";
import { isSameOriginRequest } from "../../../../../lib/auth/request";
import {
  serializeSchedulePreview,
} from "../../../../../lib/trips/trip-data";
import {
  normalizeTripSchedule,
  TripScheduleError,
} from "../../../../../lib/trips/trip-schedule";

export const runtime = "nodejs";

type PreviewRequest = {
  routeId?: unknown;
  stopTimes?: unknown;
};

export async function POST(
  request: Request,
): Promise<NextResponse> {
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

  let body: PreviewRequest;

  try {
    body = (await request.json()) as PreviewRequest;
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  const routeId =
    typeof body.routeId === "string"
      ? body.routeId.trim()
      : "";

  if (!routeId) {
    return NextResponse.json(
      { error: "完成経路を選択してください" },
      { status: 400 },
    );
  }

  try {
    const schedule = await normalizeTripSchedule(
      routeId,
      body.stopTimes,
    );

    return NextResponse.json({
      preview: serializeSchedulePreview(schedule),
    });
  } catch (error) {
    if (error instanceof TripScheduleError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    throw error;
  }
}
