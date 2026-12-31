"""Вхід і реєстрація на справжньому SDK Firebase з емулятором Authentication (без звернень до Google).
Потрібні npm-пакети firebase@10.14.1 і firebase-tools: шлях до папки з node_modules передай у FB_TEST_DIR. Без них перевірка пропускається.
Firestore тут недоступний (його емулятор завантажується з серверів Google), тому синхронізацію перевіряє e2e_sync.py на імітованій хмарі."""
import json, os, re, signal, subprocess, tempfile, time, urllib.request
from pathlib import Path
from e2e_lib import *

FB = Path(os.environ.get("FB_TEST_DIR", "/home/claude/fbtest"))
SDK = FB / "node_modules" / "firebase"
EMU = "http://127.0.0.1:9099"
PROJECT = "demo-journal"
CFG = {"apiKey": "AIzaFake", "authDomain": "demo-journal.firebaseapp.com", "projectId": PROJECT, "appId": "1:1:web:1"}
PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36"


def http(method, url, body=None, headers=None):
    req = urllib.request.Request(url, method=method, data=body, headers=headers or {})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=10) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def start_emulator():
    d = Path(tempfile.mkdtemp())
    (d / "firebase.json").write_text(json.dumps({"emulators": {"auth": {"port": 9099, "host": "127.0.0.1"}, "ui": {"enabled": False}}}))
    p = subprocess.Popen([str(FB / "node_modules/.bin/firebase"), "--project", PROJECT, "emulators:start", "--only", "auth"], cwd=d,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(120):
        try:
            http("GET", EMU); return p
        except OSError:
            time.sleep(0.5)
    os.killpg(p.pid, signal.SIGTERM)
    raise RuntimeError("емулятор Authentication не запустився")


def fb_context(env, file_cfg=True, state=None, **kw):
    """Профіль браузера, у якому SDK береться з npm, а запити входу йдуть в емулятор. file_cfg: налаштування лежать у firebase-config.js сайту."""
    opts = {"viewport": {"width": 1280, "height": 900}, "accept_downloads": True, "service_workers": "block"}
    ctx = env.browser.new_context(**{**opts, **kw})
    ctx.hosts = []
    def sdk(route):
        name = route.request.url.split("/")[-1]
        route.fulfill(status=200, content_type="text/javascript", headers={"Access-Control-Allow-Origin": "*"}, body=(SDK / name).read_text(encoding="utf-8"))
    def auth(route):
        r = route.request
        ctx.hosts.append(re.sub(r"https://([^/]+)/.*", r"\1", r.url))
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*"}
        if r.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors)
        st, body, h = http(r.method, EMU + "/" + r.url.split("://", 1)[1], r.post_data_buffer, {"Content-Type": r.headers.get("content-type", "application/json")})
        route.fulfill(status=st, headers={**cors, "Content-Type": h.get("Content-Type", h.get("content-type", "application/json"))}, body=body)
    ctx.route(re.compile(r"https://www\.gstatic\.com/firebasejs/.*"), sdk)
    ctx.route(re.compile(r"https://(identitytoolkit|securetoken)\.googleapis\.com/.*"), auth)
    ctx.route(re.compile(r"https://firestore\.googleapis\.com/.*"), lambda r: r.abort())
    if file_cfg:
        ctx.route("**/firebase-config.js", lambda r: r.fulfill(content_type="text/javascript", body=f"window.JOURNAL_FIREBASE = {json.dumps(CFG)};"))
    return ctx


def fill(pg, email, pw, pw2=None):
    pg.fill("#acc-email", email); pg.fill("#acc-pass", pw)
    if pw2 is not None:
        pg.fill("#acc-pass2", pw2)
    pg.click("#acc-submit")


def err(pg):
    pg.wait_for_selector("#acc-form .acc-error:not([hidden])", timeout=8000)
    return pg.inner_text("#acc-form .acc-error")


def signed(pg, email):
    pg.wait_for_selector("#acc-btn.is-in", timeout=10000)
    return eq(pg.inner_text("#acc-btn .acc-name") or pg.get_attribute("#acc-btn", "aria-label"), email, "у шапці пошта користувача")


def t_signup_login(env):
    http("DELETE", f"{EMU}/emulator/v1/projects/{PROJECT}/accounts", headers={"Authorization": "Bearer owner"})
    # перше відкриття: одразу форма входу, без жодних налаштувань бази
    ctx = fb_context(env); pg = env.page(ctx)
    pg.wait_for_selector("#acc-dialog[open]", timeout=10000)
    eq(pg.inner_text("#acc-title"), "Вхід у журнал", "вікно входу при першому відкритті")
    txt = pg.inner_text("#acc-body")
    ok("firebase" not in txt.lower() and pg.locator("#acc-cfg, #acc-cfg-file").count() == 0, "жодних налаштувань бази у вікні входу")
    ok(pg.locator("#acc-backup").count() == 0, "у вікні першого входу немає зайвого (копії, очищення)")
    pg.screenshot(path=str(ROOT / "tests" / "out_gate.png"))
    # перевірки форми реєстрації
    pg.click("#acc-tab-signup"); eq(pg.get_attribute("#acc-tab-signup", "aria-selected"), "true", "вкладка реєстрації")
    fill(pg, "ivan@test.io", "123", "123"); ok("6 символів" in err(pg), "короткий пароль")
    fill(pg, "ivan@test.io", "secret1", "secret2"); ok("не збігаються" in err(pg), "різні паролі")
    fill(pg, "не-пошта", "secret1", "secret1"); ok("Невірна адреса" in err(pg), "невірна пошта: " + err(pg))
    pg.check("#acc-show"); eq(pg.get_attribute("#acc-pass", "type"), "text", "пароль можна показати")
    fill(pg, "ivan@test.io", "secret1", "secret1")
    signed(pg, "ivan@test.io")
    pg.wait_for_selector("#acc-dialog:not([open])", state="attached"); ok("Акаунт створено" in pg.inner_text("#jr-toasts"), "повідомлення про створення")
    # після перезавантаження вхід збережено, вікно не з'являється
    pg.reload(); signed(pg, "ivan@test.io"); time.sleep(0.4)
    ok(not pg.locator("#acc-dialog[open]").count(), "після входу вікно більше не показується")
    # вихід
    pg.click("#acc-btn"); pg.click("#acc-out"); pg.click("dialog[open].jr-dialog .is-primary")
    pg.wait_for_selector("#acc-form"); eq(pg.inner_text("#acc-btn .acc-name"), "Увійти", "після виходу кнопка «Увійти»")
    # cleardot.gif: Firestore так перевіряє зв'язок, коли його сервер недоступний (тут ми його вимкнули навмисно)
    eq([x for x in pg.evaluate("window.__csp") if "cleardot" not in x], [], "без порушень CSP")
    ctx.close()
    # інший пристрій: лише пошта й пароль
    ctx = fb_context(env); pg = env.page(ctx); pg.wait_for_selector("#acc-dialog[open]")
    fill(pg, "ivan@test.io", "wrong-pass"); ok("Невірна пошта або пароль" in err(pg), "невірний пароль: " + err(pg))
    fill(pg, "ivan@test.io", "secret1"); signed(pg, "ivan@test.io")
    ctx.close()
    # повторна реєстрація
    ctx = fb_context(env); pg = env.page(ctx); pg.wait_for_selector("#acc-dialog[open]"); pg.click("#acc-tab-signup")
    fill(pg, "ivan@test.io", "secret1", "secret1"); ok("вже є" in err(pg), "пошта зайнята: " + err(pg))
    # забутий пароль
    pg.click("#acc-tab-login"); eq(pg.input_value("#acc-email"), "ivan@test.io", "пошта лишилась при зміні вкладки")
    pg.click("#acc-forgot"); pg.wait_for_selector("#acc-body .acc-ok"); ok("лист" in pg.inner_text("#acc-body .acc-ok"), "лист для скидання")
    codes = json.loads(http("GET", f"{EMU}/emulator/v1/projects/{PROJECT}/oobCodes")[1])["oobCodes"]
    ok(any(c["email"] == "ivan@test.io" and c["requestType"] == "PASSWORD_RESET" for c in codes), "Firebase отримав запит на скидання пароля")
    # можна без акаунта, і більше не питає
    pg.click("#acc-skip"); pg.reload(); pg.wait_for_selector("#jr-side:not([hidden])"); time.sleep(1.2)
    ok(not pg.locator("#acc-dialog[open]").count(), "після «Продовжити без акаунта» вікно не нав'язується")
    eq(pg.inner_text("#acc-btn .acc-name"), "Увійти", "але кнопка «Увійти» є")
    pg.click("#acc-btn"); ok(pg.is_visible("#acc-form") and pg.is_visible("#acc-backup"), "з кнопки: форма входу й копії")
    ctx.close()


def t_phone(env):
    ctx = fb_context(env, viewport={"width": 390, "height": 844}, user_agent=PHONE, is_mobile=True, has_touch=True)
    pg = env.page(ctx); t = time.time(); pg.wait_for_selector("#acc-dialog[open]", timeout=10000)
    ok(time.time() - t < 6, "на телефоні вікно входу з'являється без зависання")
    pg.click("#acc-tab-signup"); fill(pg, "phone@test.io", "secret1", "secret1")
    pg.wait_for_selector("#acc-btn.is-in", state="attached", timeout=10000)
    eq([x for x in pg.evaluate("window.__csp") if "cleardot" not in x], [], "на телефоні без порушень CSP (немає iframe і чужих скриптів)")
    pg.reload(); pg.wait_for_selector("#acc-btn.is-in", state="attached", timeout=10000)
    w = pg.evaluate("[document.documentElement.scrollWidth, innerWidth]"); ok(w[0] <= w[1], f"без горизонтальної прокрутки {w}")
    pg.wait_for_selector("body.is-sync-bad", timeout=20000); ok(True, "на кнопці меню позначка, що синхронізація не вдалась")
    pg.click("#jr-side-toggle"); pg.click("#acc-btn"); pg.wait_for_selector("#acc-body .acc-error:not([hidden])", timeout=20000)
    ok("Немає зв'язку" in pg.inner_text("#acc-body .acc-error") and "Помилка синхронізації" in pg.inner_text("#acc-status"), "база недоступна: чесна помилка, а не «Синхронізовано»")
    pg.screenshot(path=str(ROOT / "tests" / "out_phone_in.png"))
    ctx.close()


def t_paste_once(env):
    """Налаштування вставили на одному пристрої: застосунок дає готовий файл, з яким інші пристрої питають лише пошту."""
    ctx = fb_context(env, file_cfg=False); pg = env.page(ctx); time.sleep(0.5)
    ok(not pg.locator("#acc-dialog[open]").count(), "без бази вікно входу не нав'язується")
    pg.click("#acc-btn"); ok("Вхід ще не ввімкнено" in pg.inner_text("#acc-body"), "пояснення, чому входу немає")
    pg.fill("#acc-cfg", "const firebaseConfig = {\n" + "".join(f'  {k}: "{v}",\n' for k, v in CFG.items()) + "};"); pg.click("#acc-cfg-save")
    pg.wait_for_selector("#acc-form"); pg.wait_for_selector("#acc-share")
    pg.screenshot(path=str(ROOT / "tests" / "out_share.png"))
    with pg.expect_download() as d:
        pg.click("#acc-cfg-file")
    eq(d.value.suggested_filename, "firebase-config.js", "назва файлу")
    text = Path(d.value.path()).read_text(encoding="utf-8")
    ctx.close()
    ctx = fb_context(env, file_cfg=False); ctx.route("**/firebase-config.js", lambda r: r.fulfill(content_type="text/javascript", body=text))
    pg = env.page(ctx); pg.wait_for_selector("#acc-dialog[open]", timeout=10000)
    eq(pg.evaluate("JL.cloud.config()"), CFG, "інший пристрій прочитав налаштування з файлу")
    # файл важливіший за старі налаштування пристрою
    pg.evaluate("localStorage.setItem('journal.firebase.v1', JSON.stringify({apiKey:'old',authDomain:'old',projectId:'old',appId:'old'}))")
    eq(pg.evaluate("JL.cloud.config().projectId"), PROJECT, "файл сайту має перевагу над старими налаштуваннями пристрою")
    ctx.close()


TESTS = [("signup_login", t_signup_login), ("phone", t_phone), ("paste_once", t_paste_once)]

if __name__ == "__main__":
    import sys
    if not (SDK / "firebase-auth.js").exists() or not (FB / "node_modules/.bin/firebase").exists():
        print("ПРОПУЩЕНО: немає npm-пакетів firebase і firebase-tools (див. DEV.md)"); sys.exit(0)
    emu = start_emulator()
    try:
        code = run(TESTS, sys.argv[1] if len(sys.argv) > 1 else None)
    finally:
        os.killpg(emu.pid, signal.SIGTERM)
    sys.exit(code)
