import * as argon2 from "argon2";
import { NextResponse } from "next/server";
import { isSameOriginRequest } from "../../../../lib/auth/request";
import { getCurrentSession } from "../../../../lib/auth/session";
import { db } from "../../../../lib/db";

export const runtime = "nodejs";

type ChangePasswordRequest = {
  currentPassword?: unknown;
  newPassword?: unknown;
};

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "不正なリクエストです" },
      { status: 403 },
    );
  }

  const session = await getCurrentSession();

  if (!session) {
    return NextResponse.json(
      { error: "ログインが必要です" },
      { status: 401 },
    );
  }

  let body: ChangePasswordRequest;

  try {
    body = (await request.json()) as ChangePasswordRequest;
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が不正です" },
      { status: 400 },
    );
  }

  const currentPassword =
    typeof body.currentPassword === "string"
      ? body.currentPassword
      : "";

  const newPassword =
    typeof body.newPassword === "string"
      ? body.newPassword
      : "";

  if (newPassword.length < 12 || newPassword.length > 128) {
    return NextResponse.json(
      {
        error:
          "新しいパスワードは12文字以上128文字以下にしてください",
      },
      { status: 400 },
    );
  }

  const user = await db.user.findUnique({
    where: {
      id: session.user.id,
    },
  });

  if (!user || !user.isActive) {
    return NextResponse.json(
      { error: "ユーザーが見つかりません" },
      { status: 401 },
    );
  }

  const currentPasswordMatches = await argon2.verify(
    user.passwordHash,
    currentPassword,
  );

  if (!currentPasswordMatches) {
    return NextResponse.json(
      { error: "現在のパスワードが正しくありません" },
      { status: 400 },
    );
  }

  const passwordIsUnchanged = await argon2.verify(
    user.passwordHash,
    newPassword,
  );

  if (passwordIsUnchanged) {
    return NextResponse.json(
      {
        error:
          "現在のパスワードとは異なるパスワードを指定してください",
      },
      { status: 400 },
    );
  }

  const passwordHash = await argon2.hash(newPassword, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  const now = new Date();

  await db.$transaction(async (transaction) => {
    await transaction.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
    });

    await transaction.session.updateMany({
      where: {
        userId: user.id,
        id: {
          not: session.id,
        },
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await transaction.auditLog.create({
      data: {
        userId: user.id,
        action: "PASSWORD_CHANGED",
        entityType: "User",
        entityId: user.id,
        afterData: {
          mustChangePassword: false,
        },
      },
    });
  });

  return NextResponse.json({
    ok: true,
  });
}