import { expect, it } from "vitest";
import { projectUrl, settingsProblem } from "./env";

it("finds the project address in what people paste", () => {
  const right = "https://abcdefghijklmnopqrst.supabase.co";
  for (const v of [
    right,
    ` ${right}/ `,
    `"${right}"`,
    `${right}/rest/v1/`,
    "https://supabase.com/dashboard/project/abcdefghijklmnopqrst",
    "https://supabase.com/dashboard/project/abcdefghijklmnopqrst/settings/api-keys",
    "abcdefghijklmnopqrst",
  ]) expect(projectUrl(v), v).toBe(right);
  expect(projectUrl("http://127.0.0.1:54999")).toBe("http://127.0.0.1:54999");
});

it("explains settings that can't work", () => {
  expect(settingsProblem(projectUrl("https://supabase.com/dashboard/org/x"), "k")).toContain("NEXT_PUBLIC_SUPABASE_URL");
  expect(settingsProblem(projectUrl(undefined), "k")).toContain("NEXT_PUBLIC_SUPABASE_URL");
  expect(settingsProblem("https://a.supabase.co", "")).toContain("PUBLISHABLE_KEY");
  expect(settingsProblem("https://a.supabase.co", "k")).toBeNull();
});
