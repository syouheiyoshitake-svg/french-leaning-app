import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAllowedEmail } from "@/lib/allowed";
import { settingsProblem, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login", "/auth/callback"];

/** Refreshes the session, and sends anyone who isn't signed in to the login page. */
export async function proxy(request: NextRequest) {
  // Wrong settings: let the login page load, so it can say what to fix
  if (settingsProblem()) {
    return request.nextUrl.pathname === "/login" ? NextResponse.next() : NextResponse.redirect(new URL("/login", request.url));
  }
  // Supabase falls back to the Site URL when the callback address isn't on its list.
  // The sign-in result then arrives here, so pass it on instead of dropping it.
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === "/" && (searchParams.has("code") || searchParams.has("error"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const path = request.nextUrl.pathname;
  if (PUBLIC_PATHS.includes(path) || (claims && isAllowedEmail(claims.email))) return response;

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = claims ? "?error=forbidden" : "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/).*)"],
};
