import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isAllowedEmail } from "@/lib/allowed";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

/** Google sends the person back here with a code, which is exchanged for a session. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  let reason = searchParams.get("error_code") ?? searchParams.get("error") ?? "no_code";
  if (code) {
    const store = await cookies();
    const supabase = createServerClient(
      SUPABASE_URL,
      SUPABASE_KEY,
      {
        cookies: {
          getAll: () => store.getAll(),
          setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
        },
      },
    );
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (isAllowedEmail(data.user?.email)) return NextResponse.redirect(`${origin}/`);
      await supabase.auth.signOut();
      return NextResponse.redirect(`${origin}/login?error=forbidden`);
    }
    reason = error.code ?? error.name;
  }
  return NextResponse.redirect(`${origin}/login?error=auth&reason=${encodeURIComponent(reason)}`);
}
