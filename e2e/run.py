"""Browser test: phone studies offline, reopens the app offline, then syncs to the laptop.
Start e2e/fake-supabase.mjs and `next start -p 3111` first."""
import base64, json, sys, time
from playwright.sync_api import sync_playwright

U = "http://127.0.0.1:3111"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
user = {"id": "00000000-0000-0000-0000-000000000001", "aud": "authenticated", "role": "authenticated", "email": "test@example.com"}
exp = int(time.time()) + 86400
jwt = f'{b64({"alg":"HS256","typ":"JWT"})}.{b64({"sub":user["id"],"exp":exp,"email":user["email"],"role":"authenticated"})}.c2ln'
session = {"access_token": jwt, "refresh_token": "r", "token_type": "bearer", "expires_in": 86400, "expires_at": exp, "user": user}
cookie = {"name": "sb-127-auth-token", "value": "base64-" + b64(session), "url": U}
VOICE = """
window.spoken=[];
const v=[{name:'Test FR',lang:'fr-FR',voiceURI:'t',localService:true}];
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>v,addEventListener(){},cancel(){},speak(u){window.spoken.push(u.text);setTimeout(()=>u.onend&&u.onend(),30)}}});
window.SpeechSynthesisUtterance=function(t){this.text=t};
"""
words = {w["word"]: w for w in json.load(open("src/data/words/batch-1.json"))}

def device(b, **kw):
    c = b.new_context(**kw); c.add_cookies([cookie]); c.add_init_script(VOICE)
    p = c.new_page(); p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e)))
    return c, p

def play(p, shots=False):
    """Answers the whole session; gets the second question wrong on purpose."""
    n = 0; missed = False
    while p.get_by_role("progressbar").count():
        if p.get_by_role("button", name="Play the word again").count():
            sp = p.evaluate("spoken.at(-1)"); w = next(x for x in words.values() if x["speak"] == sp)
        elif p.locator("mark").count(): w = next(x for x in words.values() if x["example"] == p.locator(".plaque p").inner_text())
        else: w = words[p.locator(".plaque p").first.inner_text()]
        if shots and n == 0: p.screenshot(path=f"{OUT}/question.png")
        opts = p.locator("ul button"); texts = [opts.nth(i).locator("span.flex-1").inner_text() for i in range(4)]
        k = texts.index(w["meaning"])
        if n == 1: k = (k + 1) % 4; missed = True
        opts.nth(k).click(); p.wait_for_timeout(250)
        if shots and n in (0, 1): p.screenshot(path=f"{OUT}/answer{n}.png")
        p.get_by_role("button", name="Sure", exact=True).or_(p.get_by_role("button", name="Next", exact=True)).click()
        p.wait_for_timeout(120); n += 1
    return n

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    # Signed out
    c0 = b.new_context(viewport={"width": 390, "height": 844}); p0 = c0.new_page(); p0.goto(U)
    assert p0.url.endswith("/login"), p0.url
    p0.screenshot(path=f"{OUT}/login.png")

    c1, phone = device(b, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    phone.goto(U); phone.get_by_role("button", name="Study 6 words").wait_for()
    phone.screenshot(path=f"{OUT}/today.png")
    phone.wait_for_function("async()=>{const c=await caches.open('app-v1');return (await c.keys()).length>4}")
    phone.wait_for_timeout(800)

    c1.set_offline(True)
    phone.get_by_role("button", name="Study 6 words").click()
    print("offline answers:", play(phone, True))
    phone.screenshot(path=f"{OUT}/result.png")
    phone.reload(); phone.get_by_text("You're offline").wait_for()
    print("reopened offline:", phone.get_by_role("status").inner_text())
    phone.screenshot(path=f"{OUT}/offline.png")
    c1.set_offline(False); phone.evaluate("dispatchEvent(new Event('online'))")
    phone.get_by_text("You're offline").wait_for(state="detached"); phone.wait_for_timeout(500)

    c2, laptop = device(b, viewport={"width": 1280, "height": 800})
    laptop.goto(U); laptop.get_by_text("Done for now").wait_for()
    laptop.get_by_role("button", name="Progress").click(); laptop.wait_for_timeout(200)
    laptop.screenshot(path=f"{OUT}/laptop-progress.png")
    laptop.get_by_role("button", name="Words").click(); laptop.get_by_label("Search words").fill("emploi")
    laptop.locator("li button[aria-expanded]").first.click(); laptop.screenshot(path=f"{OUT}/laptop-words.png")
    laptop.get_by_role("button", name="Learning").click()
    laptop.get_by_label("Search words").fill(""); print("laptop sees:", laptop.get_by_text("words", exact=False).nth(0).inner_text(), laptop.locator("li button[aria-expanded]").count(), "learning")
    assert laptop.locator("li button[aria-expanded]").count() == 6

    # An hour later the first review comes by ear, answered with the keyboard
    laptop.clock.install(time=time.time() + 2 * 3600); laptop.reload()
    laptop.get_by_role("button", name="Study 6 words").click()
    assert laptop.get_by_text("Listen. What does it mean?").count()
    laptop.screenshot(path=f"{OUT}/laptop-listen.png")
    laptop.keyboard.press("1"); laptop.screenshot(path=f"{OUT}/laptop-answer.png"); laptop.keyboard.press("Enter"); laptop.wait_for_timeout(300)
    assert "1 / 6" in laptop.locator("header").inner_text() or "0 / 6" in laptop.locator("header").inner_text()

    # Placement, saying yes to everything, on the phone
    phone.reload(); phone.get_by_role("button", name="Start the check", exact=True).click(); phone.get_by_role("button", name="Start", exact=True).click()
    for i in range(64):
        t = phone.locator(".plaque").inner_text(); phone.get_by_role("button", name="No" if i % 2 else "Yes, I know it", exact=True).click()
    phone.get_by_text("You know about").wait_for(); phone.screenshot(path=f"{OUT}/placement.png")
    over = [p.evaluate("document.documentElement.scrollWidth>innerWidth") for p in (phone, laptop)]
    print("page errors:", phone.errors, laptop.errors, "sideways scroll:", over)
    b.close()
