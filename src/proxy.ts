import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "./lib/auth/session";

const PUBLIC_PATHS = new Set([
  "/login",
]);

export function proxy(request: NextRequest): NextResponse {
  const pathname = request.nextUrl.pathname;
  const isPublicPath = PUBLIC_PATHS.has(pathname);
  const hasSessionCookie = request.cookies.has(
    SESSION_COOKIE_NAME,
  );

  if (!isPublicPath && !hasSessionCookie) {
    return NextResponse.redirect(
      new URL("/login", request.url),
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};