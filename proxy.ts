import { NextResponse, type NextRequest } from "next/server";

/** Optimistic check only: no session cookie, go to login. Pages, actions and API routes verify the session themselves. */
export function proxy(req: NextRequest) {
  if (req.cookies.has("session")) return;
  if (req.nextUrl.pathname.startsWith("/api/")) return; // the API answers 401 itself
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  matcher: ["/((?!login|_next/|favicon.ico).*)"],
};
