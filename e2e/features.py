"""Browser test of listening, sounds, speaking and the level check.
Start e2e/fake-supabase.mjs and `next start -p 3111` first, with any AZURE_SPEECH_ values set."""
import base64, json, struct, sys, time
from playwright.sync_api import sync_playwright

U = "http://localhost:3111"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
user = {"id": "00000000-0000-0000-0000-000000000001", "aud": "authenticated", "role": "authenticated", "email": "test@example.com"}
exp = int(time.time()) + 86400 * 200
jwt = f'{b64({"alg":"HS256","typ":"JWT"})}.{b64({"sub":user["id"],"exp":exp,"email":user["email"]})}.c2ln'
cookie = {"name": "sb-127-auth-token", "url": U, "value": "base64-" + b64({"access_token": jwt, "refresh_token": "r", "token_type": "bearer", "expires_in": 86400, "expires_at": exp, "user": user})}
VOICE = """
window.spoken=[];
const v=[{name:'Test FR',lang:'fr-FR',voiceURI:'t',localService:true}];
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>v,addEventListener(){},cancel(){},speak(u){window.spoken.push(u.text);setTimeout(()=>u.onend&&u.onend(),30)}}});
window.SpeechSynthesisUtterance=function(t){this.text=t};
"""
load = lambda f: json.load(open(f"src/data/{f}.json"))
clips, sounds, bank = load("clips"), load("sounds"), load("assessment")
sent = []

def score(route):
    if route.request.method == "GET": return route.continue_()
    body = route.request.post_data_buffer
    at = body.index(b"RIFF"); channels, rate = struct.unpack("<HI", body[at + 22:at + 28])
    sent.append((channels, rate, struct.unpack("<I", body[at + 40:at + 44])[0] / 32000))
    text = body.split(b'name="text"\r\n\r\n')[1].split(b"\r\n")[0].decode()
    entry = next((p for p in sounds["phrases"] if p["text"] == text), None)
    words = entry["words"] if entry else [{"w": text, "sounds": next(t["sounds"] for t in sounds["test"] if t["word"] == text)}]
    ws = [{"w": w["w"], "s": [95, 70, 40][i % 3], "e": "None", "p": [90] * (len(w["sounds"]) - 1) + [45]} for i, w in enumerate(words)]
    route.fulfill(json={"scores": {"accuracy": 78, "fluency": 85, "completeness": 100, "words": ws}, "seconds": 1, "usage": {"day": 40, "month": 610, "dayLimit": 900, "monthLimit": 16200}})

def device(b, **kw):
    c = b.new_context(permissions=["microphone"], **kw); c.add_cookies([cookie]); c.add_init_script(VOICE); p = c.new_page(); p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e))); p.route("**/api/speech", score); p.goto(U); p.get_by_role("button", name="Today", exact=True).wait_for(); return c, p

def choose(p, text): p.locator(".option").get_by_text(text, exact=True).click()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    c1, phone = device(b, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    phone.wait_for_timeout(600); phone.screenshot(path=f"{OUT}/f-today.png", full_page=True)

    # A clip, offline on the phone
    phone.wait_for_timeout(600); c1.set_offline(True)
    phone.get_by_role("button", name="Start: Listening").click(); phone.screenshot(path=f"{OUT}/f-listen.png")
    phone.locator(".plaque").get_by_role("button", name="Listen", exact=True).click()
    clip = clips[0]
    phone.get_by_role("button", name="Play", exact=True).click()
    phone.get_by_role("button", name="Play again at normal speed").wait_for(timeout=20000)
    assert phone.evaluate("spoken.length") >= len(clip["lines"])
    phone.get_by_role("button", name="Go to the questions").click()
    for i, q in enumerate(clip["questions"]):
        phone.get_by_role("heading", name=q["question"]).wait_for()
        choose(phone, q["wrong"][0] if i == 2 else q["answer"])
        if i == 2: phone.screenshot(path=f"{OUT}/f-question.png")
        phone.get_by_role("button", name="Next", exact=True).click()
    phone.get_by_text("You got 2 of 3").wait_for()
    phone.get_by_role("button", name="gorge", exact=True).click(); phone.get_by_role("button", name="Add", exact=True).click()
    phone.get_by_text("In your words").wait_for(); phone.screenshot(path=f"{OUT}/f-transcript.png")
    phone.get_by_role("button", name="Close").click(); phone.get_by_role("button", name="Catch the words").click()
    for q in clip["catches"]: choose(phone, q["answer"]); phone.get_by_role("button", name="Next", exact=True).click()
    phone.get_by_role("heading", name="2 of 3 on the first listen").wait_for(); phone.get_by_role("button", name="Finish").click()
    c1.set_offline(False); phone.evaluate("dispatchEvent(new Event('online'))"); phone.wait_for_timeout(700)

    # The laptop has the result and the new word, which comes first
    c2, laptop = device(b, viewport={"width": 1280, "height": 800})
    laptop.get_by_role("button", name="Listen", exact=True).click(); laptop.get_by_text("2 of 3").wait_for()
    laptop.get_by_role("button", name="Today", exact=True).click(); laptop.get_by_role("button", name="Study 6 words").click()
    laptop.locator(".plaque").get_by_text("la gorge").wait_for(); laptop.get_by_role("button", name="Stop").click()

    # Sounds
    laptop.get_by_role("button", name="Sounds", exact=True).click(); laptop.wait_for_timeout(500); laptop.screenshot(path=f"{OUT}/f-sounds.png")
    laptop.get_by_role("button", name="Start listening").click(); n = 0
    ans = {("Which one sounds exactly the same?", s["prompt"]): s["answer"] for s in sounds["spelling"] if s["kind"] == "same"}
    while laptop.get_by_role("progressbar").count():
        prompt = laptop.locator("p.text-soft").first.inner_text().split("\n")[0].replace("Again", "").strip(); opts = laptop.locator(".option").all_inner_texts()
        if prompt.startswith("Which word do you hear"): a = laptop.evaluate("spoken.at(-1)")
        elif prompt.startswith("What do you hear"): said = laptop.evaluate("spoken.at(-1)"); a = next(c["answer"] for c in sounds["connected"] if c["say"] == said)
        elif prompt.startswith("Which one"): a = ans[(prompt, laptop.locator(".plaque p").inner_text())]
        else: a = next(s["answer"] for s in sounds["spelling"] if s["kind"] == "last" and sorted([s["answer"], *s["wrong"]]) == sorted(opts))
        k = opts.index(a)
        laptop.keyboard.press(str((k + 1) % len(opts) + 1 if n == 0 else k + 1)); laptop.wait_for_timeout(60)
        if n == 0: laptop.wait_for_timeout(250); laptop.screenshot(path=f"{OUT}/f-pair.png")
        laptop.keyboard.press("Enter"); laptop.wait_for_timeout(80); n += 1
    print("sound questions:", n); laptop.get_by_text("15 of 16 right first time").wait_for()

    # Speaking, with a simulated microphone
    laptop.get_by_role("button", name="Now say 5 phrases").click(); laptop.wait_for_timeout(400)
    for i in range(5):
        laptop.get_by_role("button", name="Record", exact=True).click(); laptop.get_by_role("button", name="Stop recording").wait_for(); laptop.wait_for_timeout(1100)
        laptop.get_by_role("button", name="Stop recording").click(); laptop.get_by_text("out of 100").first.wait_for()
        if i == 0: laptop.screenshot(path=f"{OUT}/f-speak.png", full_page=True)
        laptop.get_by_role("button", name="Next phrase").or_(laptop.get_by_role("button", name="Finish", exact=True)).click()
    print("recordings (channels, rate, seconds):", sent[:2], len(sent)); assert all(s[:2] == (1, 16000) and 0.8 < s[2] < 3 for s in sent)
    laptop.get_by_text("Your recent average is 78").wait_for()
    laptop.get_by_role("button", name="Test the scoring first").click(); laptop.wait_for_timeout(400)
    for i in range(2):
        laptop.get_by_role("button", name="Record", exact=True).click(); laptop.wait_for_timeout(900); laptop.get_by_role("button", name="Stop recording").click()
        if i == 1: laptop.screenshot(path=f"{OUT}/f-test.png")
        laptop.get_by_role("button", name="Next", exact=True).click()
    laptop.get_by_role("button", name="Stop", exact=True).click()

    # Level check: strong grammar, weak listening
    laptop.get_by_role("button", name="Level check").click(); laptop.get_by_role("button", name="Start the level check").click(); laptop.get_by_role("button", name="Begin").click()
    known = {w for band in bank["vocabulary"][0]["bands"][:2] for w in band}
    for _ in range(40): laptop.get_by_role("button", name="Yes, I know it" if laptop.locator(".plaque").inner_text() in known else "No", exact=True).click()
    q = 0
    while laptop.get_by_role("progressbar").count():
        kind = laptop.locator("p.text-soft").first.inner_text()
        if kind.startswith("Listening"): laptop.get_by_role("button", name="Play", exact=True).click(); text = laptop.evaluate("spoken.at(-1)")
        elif kind.startswith("Reading"): text = laptop.locator("section p").first.inner_text()
        else: text = laptop.locator(".plaque p").inner_text()
        item = next(i for i in bank["items"] if " ".join(i["text"].replace("___", " ").split()) == " ".join(text.split()))
        if q in (0, 12, 22): laptop.screenshot(path=f"{OUT}/f-check{q}.png")
        choose(laptop, item["wrong"][0] if kind.startswith("Listening") else item["answer"]); laptop.wait_for_timeout(40); q += 1
    laptop.get_by_text("Check finished").wait_for(); laptop.screenshot(path=f"{OUT}/f-result.png")
    print("level check questions:", q, "|", " ".join(laptop.locator("main li").all_inner_texts()).replace("\n", " "), "|", laptop.locator(".plaque p").inner_text())
    laptop.get_by_role("button", name="Finish").click(); laptop.get_by_text("Next check:").wait_for(); laptop.screenshot(path=f"{OUT}/f-levels.png")
    laptop.get_by_role("button", name="Today", exact=True).click(); laptop.get_by_text("your weakest skill").wait_for(); laptop.screenshot(path=f"{OUT}/f-laptop-today.png")
    phone.reload(); phone.get_by_role("button", name="More", exact=True).click(); phone.wait_for_timeout(700); phone.get_by_role("button", name="Level check").click(); phone.get_by_text("Next check:").wait_for(); phone.screenshot(path=f"{OUT}/f-phone-levels.png")
    wide = []
    for t in ["Today", "Grammar", "Listen", "Sounds"]: phone.get_by_role("button", name=t, exact=True).first.click(); phone.wait_for_timeout(150); wide.append(phone.evaluate("document.documentElement.scrollWidth>innerWidth"))
    print("errors:", phone.errors, laptop.errors, "sideways:", wide)
    b.close()
