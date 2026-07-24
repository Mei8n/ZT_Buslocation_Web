import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import {
  clearSessionCookie,
  hashSessionToken,
  SESSION_COOKIE_NAME,
} from "../../../../lib/auth/session";
import { db } from "../../../../lib/db";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "不正なリクエストです" },
      { status: 403 },
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    const tokenHash = hashSessionToken(token);

    const session = await db.session.findUnique({
      where: {
        tokenHash,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (session) {
      const now = new Date();

      await db.$transaction([
        db.session.update({
          where: {
            id: session.id,
          },
          data: {
            revokedAt: now,
          },
        }),
        db.auditLog.create({
          data: {
            userId: session.userId,
            action: "LOGOUT",
            entityType: "Session",
            entityId: session.id,
          },
        }),
      ]);
    }
  }

  await clearSessionCookie();

  return NextResponse.redirect(new URL("/login", request.url), 303);
}