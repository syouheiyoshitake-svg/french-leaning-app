/**
 * The project's API address, such as https://abcd.supabase.co.
 * The dashboard address (supabase.com/dashboard/project/abcd) is an easy one to paste by mistake,
 * so the right address is worked out from it. Extra paths and slashes are dropped too.
 */
export function projectUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim().replace(/^["']|["']$/g, "");
  const ref = value.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i)?.[1] ?? value.match(/^[a-z0-9]{20}$/)?.[0];
  if (ref) return `https://${ref}.supabase.co`;
  try {
    return new URL(value).origin;
  } catch {
    return value;
  }
}

export const SUPABASE_URL = projectUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
export const SUPABASE_KEY = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "").trim();

/** What is wrong with the settings, in words, or null if they look right. */
export function settingsProblem(url = SUPABASE_URL, key = SUPABASE_KEY): string | null {
  if (!/^https?:\/\/[^/]+$/.test(url) || /^https?:\/\/(www\.)?supabase\.com$/.test(url))
    return "NEXT_PUBLIC_SUPABASE_URL isn't a project address. In Vercel, set it to https://<project id>.supabase.co, then redeploy.";
  if (!key) return "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing. Add it in Vercel, then redeploy.";
  return null;
}
