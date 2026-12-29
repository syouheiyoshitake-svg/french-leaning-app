"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { settingsProblem } from "@/lib/supabase/env";

const ERRORS: Record<string, string> = {
  forbidden: "This Google account isn't on the app's allowed list. Sign in with another one, or add it to ALLOWED_EMAILS.",
  auth: "Sign-in didn't finish. Please try again.",
};

function Login() {
  const params = useSearchParams();
  const error = params.get("error");
  const reason = params.get("reason")?.match(/^\w{1,60}$/)?.[0];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    const sb = createClient();
    if (error === "forbidden") await sb.auth.signOut();
    const { error: e } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    if (e) {
      setFailed(e.message);
      setBusy(false);
    }
  }

  const problem = settingsProblem();
  const message = problem ?? failed ?? (error ? (ERRORS[error] ?? ERRORS.auth) : null);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
      <h1 className="text-center text-5xl font-bold text-enamel">Mot à mot</h1>
      <p className="text-center text-soft">French vocabulary, a few minutes at a time.</p>
      {message && <p role="alert" className="rounded-lg bg-bad-tint px-4 py-3 text-bad">{message}{error === "auth" && reason && ` (Reason: ${reason})`}</p>}
      <button onClick={signIn} disabled={busy || problem !== null} className="rounded-lg bg-enamel py-4 text-lg font-bold text-white disabled:opacity-60">
        {busy ? "Opening Google…" : "Sign in with Google"}
      </button>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
