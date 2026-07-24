import * as argon2 from "argon2";
import { NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import {
  createSessionExpiration,
  generateSessionToken,
  hashSessionToken,
  setSessionCookie,
} from "../../../../lib/auth/session";
import { db } from "../../../../lib/db";

export const runtime = "nodejs";

type LoginRequest = {
  loginId?: unknown;
  password?: unknown;
};

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "不正なリクエストです" },
      { status: 403 },
    );
  }

  let body: LoginRequest;

  try {
    body = (await request.json()) as LoginRequest;
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  const loginId =
    typeof body.loginId === "string" ? body.loginId.trim() : "";

  const password =
    typeof body.password === "string" ? body.password : "";

  if (
    loginId.length < 1 ||
    loginId.length > 100 ||
    password.length < 1 ||
    password.length > 512
  ) {
    return NextResponse.json(
      { error: "ログインIDまたはパスワードが正しくありません" },
      { status: 401 },
    );
  }

  const user = await db.user.findUnique({
    where: {
      loginId,
    },
  });

  let passwordMatches = false;

  if (user?.isActive) {
    try {
      passwordMatches = await argon2.verify(
        user.passwordHash,
        password,
      );
    } catch {
      passwordMatches = false;
    }
  }

  if (!user || !user.isActive || !passwordMatches) {
    return NextResponse.json(
      { error: "ログインIDまたはパスワードが正しくありません" },
      { status: 401 },
    );
  }

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = createSessionExpiration();
  const now = new Date();

  await db.$transaction(async (transaction) => {
    await transaction.session.deleteMany({
      where: {
        userId: user.id,
        OR: [
          {
            expiresAt: {
              lte: now,
            },
          },
          {
            revokedAt: {
              not: null,
            },
          },
        ],
      },
    });

    await transaction.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    await transaction.user.update({
      where: {
        id: user.id,
      },
      data: {
        lastLoginAt: now,
      },
    });

    await transaction.auditLog.create({
      data: {
        userId: user.id,
        action: "LOGIN_SUCCESS",
        entityType: "User",
        entityId: user.id,
        afterData: {
          loginId: user.loginId,
        },
      },
    });
  });

  await setSessionCookie(token, expiresAt);

  return NextResponse.json({
    ok: true,
    mustChangePassword: user.mustChangePassword,
  });
}