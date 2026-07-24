import { Role } from "@prisma/client";
import { NextResponse } from "next/server";

import {
  getCurrentSession,
  type CurrentSession,
} from "./session";

type AdminAuthResult =
  | {
      ok: true;
      session: CurrentSession;
    }
  | {
      ok: false;
      response: NextResponse;
    };

export async function requireAdminForApi(): Promise<AdminAuthResult> {
  const session = await getCurrentSession();

  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "ログインが必要です" },
        { status: 401 },
      ),
    };
  }

  if (session.user.mustChangePassword) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "先にパスワードを変更してください" },
        { status: 403 },
      ),
    };
  }

  if (session.user.role !== Role.ADMIN) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "管理者権限が必要です" },
        { status: 403 },
      ),
    };
  }

  return {
    ok: true,
    session,
  };
}