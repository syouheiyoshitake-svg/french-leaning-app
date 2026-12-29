"""Browser test of the grammar module: diagnostic on the phone, lessons on the laptop.
Start e2e/fake-supabase.mjs and `next start -p 3111` first."""
import base64, json, re, sys, time
from playwright.sync_api import sync_playwright

U = "http://127.0.0.1:3111"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
user = {"id": "00000000-0000-0000-0000-000000000001", "aud": "authenticated", "role": "authenticated", "email": "test@example.com"}
exp = int(time.time()) + 86400
jwt = f'{b64({"alg":"HS256","typ":"JWT"})}.{b64({"sub":user["id"],"exp":exp,"email":user["email"]})}.c2ln'
cookie = {"name": "sb-127-auth-token", "url": U, "value": "base64-" + b64({"access_token": jwt, "refresh_token": "r", "token_type": "bearer", "expires_in": 86400, "expires_at": exp, "user": user})}
VOICE = """
window.spoken=[];
const v=[{name:'Test FR',lang:'fr-FR',voiceURI:'t',localService:true}];
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>v,addEventListener(){},cancel(){},speak(u){window.spoken.push(u.text);setTimeout(()=>u.onend&&u.onend(),30)}}});
window.SpeechSynthesisUtterance=function(t){this.text=t};
"""
topics = json.load(open("src/data/grammar/topics.json"))
items = [i for t in topics for i in t["items"]] + json.load(open("src/data/grammar/diagnostic.json"))
norm = lambda s: re.sub(r"\s+", " ", s.replace("___", " ")).strip()
by = {norm(i["sentence"]): i for i in items}

def device(b, **kw):
    c = b.new_context(**kw); c.add_cookies([cookie]); c.add_init_script(VOICE); p = c.new_page(); p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e))); p.goto(U); p.get_by_role("button", name="Grammar", exact=True).click(); return c, p

def play(p, wrong=(), shots={}):
    n = typed = 0
    while p.get_by_role("progressbar").count():
        text = p.evaluate("spoken.at(-1)") if p.get_by_role("button", name="Play the sentence again").count() else p.locator(".plaque p").first.inner_text()
        i = by[norm(text)]
        if n in shots: p.screenshot(path=f"{OUT}/{shots[n]}-q.png")
        box = p.get_by_label("Your answer")
        if box.count():
            typed += 1
            if n in wrong: box.press_sequentially("zut")
            else:
                for ch in i["answer"]:
                    b = p.get_by_role("group", name="Accents").get_by_role("button", name=ch, exact=True) if ch in "éèêàâçîôûùœ" else None
                    b.click() if b else box.press_sequentially(ch); p.wait_for_timeout(20)
                assert box.input_value() == i["answer"], (box.input_value(), i["answer"])
            box.press("Enter")
        else:
            opts = p.locator(".option"); all_ = opts.all_inner_texts()
            opts.nth(next(k for k, o in enumerate(all_) if (o != i["answer"]) == (n in wrong))).click()
        p.wait_for_timeout(230)
        if n in shots: p.screenshot(path=f"{OUT}/{shots[n]}-a.png")
        p.keyboard.press("Enter"); p.wait_for_timeout(60); n += 1
    return n, typed

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    c1, phone = device(b, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    phone.wait_for_timeout(800); c1.set_offline(True)
    phone.get_by_role("button", name="Start the check").click()
    print("diagnostic on the phone, offline:", play(phone, wrong=(9, 18)))  # misses passé composé and direct pronouns
    phone.wait_for_timeout(200); phone.screenshot(path=f"{OUT}/g-diag.png")
    assert "28 of 30" in phone.locator("h1").inner_text()
    phone.get_by_role("button", name="See your plan").click(); phone.screenshot(path=f"{OUT}/g-phone.png")
    c1.set_offline(False); phone.evaluate("dispatchEvent(new Event('online'))"); phone.wait_for_timeout(800)

    c2, laptop = device(b, viewport={"width": 1280, "height": 800})
    laptop.get_by_role("heading", name="Passé composé: avoir or être").first.wait_for(); laptop.screenshot(path=f"{OUT}/g-home.png")
    laptop.get_by_role("button", name="Learn", exact=True).click(); laptop.screenshot(path=f"{OUT}/g-lesson.png", full_page=True)
    laptop.get_by_role("button", name="Try 4 questions").click(); print("learn:", play(laptop))
    laptop.get_by_role("button", name="Back to grammar").click()
    laptop.get_by_role("button", name="Practise", exact=True).click()
    print("practise:", play(laptop, wrong=(1, 9), shots={1: "g-choose", 8: "g-type", 9: "g-typewrong"}))
    laptop.get_by_text("10 of 12 right first time").wait_for(); laptop.get_by_role("button", name="Back to grammar").click()
    laptop.get_by_role("button", name="Mix", exact=True).click(); print("mix:", play(laptop))
    laptop.get_by_role("button", name="Back to grammar").click()
    laptop.locator(".plaque").get_by_text("Direct object pronouns").wait_for()  # imparfait was solid
    laptop.get_by_role("button", name="Progress").click(); laptop.screenshot(path=f"{OUT}/g-progress.png")
    laptop.clock.install(time=time.time() + 60 * 86400); laptop.reload(); laptop.get_by_role("button", name="Grammar", exact=True).click()
    laptop.get_by_role("button", name="Review", exact=True).click(); print("reviews:", play(laptop))
    phone.reload(); phone.get_by_role("button", name="Grammar", exact=True).click(); phone.locator(".plaque").get_by_text("Direct object").wait_for()
    phone.get_by_role("button", name="Learn", exact=True).click(); phone.wait_for_timeout(200); phone.screenshot(path=f"{OUT}/g-phone-lesson.png")
    print("errors:", phone.errors, laptop.errors, "sideways:", [p.evaluate("document.documentElement.scrollWidth>innerWidth") for p in (phone, laptop)])
    b.close()
