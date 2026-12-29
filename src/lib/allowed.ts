/**
 * Only the addresses in ALLOWED_EMAILS (comma separated) may use the app.
 * An empty list lets nobody in, so a forgotten setting never opens the app to everyone.
 */
export function isAllowedEmail(email: unknown, raw = process.env.ALLOWED_EMAILS): boolean {
  const list = (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return typeof email === "string" && list.includes(email.toLowerCase());
}
