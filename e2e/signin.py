"""Browser test: Google's result arrives at the home page instead of /auth/callback."""
from playwright.sync_api import sync_playwright

U = "http://localhost:3111"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    p = b.new_page()
    p.route("**/auth/v1/authorize**", lambda r: r.fulfill(status=302, headers={"location": f"{U}/?code=abc"}))
    p.goto(U)
    p.get_by_role("button", name="Sign in with Google").click()
    p.get_by_role("button", name="Study 6 words").wait_for()
    print("signed in at", p.url)
    q = b.new_context().new_page()
    q.goto(f"{U}/?error=server_error&error_code=unexpected_failure")
    print("failure shows:", q.locator("p[role=alert]").inner_text())
    q.screenshot(path="/tmp/shots/login2.png")
    b.close()
