/* Журнал: спільне ядро (запити до сервера, стан, діалоги підтвердження, сповіщення, форматування).
   Увесь текст вставляється через textContent. */
(function () {
  "use strict";
  const { el } = window.UI;

  const JR = (window.JR = { el, state: { journals: [], current: null, fields: [], meta: null }, bus: new EventTarget() });

  // ---------------------------------------------------------------- запити
  // У цій версії «сервер» працює прямо в браузері (lib/jl-api.js): ті самі запити, але дані лежать у IndexedDB цього пристрою.
  JR.api = window.JL.api;

  // ---------------------------------------------------------------- форматування
  const pad = (n) => String(n).padStart(2, "0");
  JR.fmt = {
    num(x, d = 2) {
      if (x == null || x === "") return "—";
      const n = Number(x);
      return Number.isFinite(n) ? n.toLocaleString("uk-UA", { maximumFractionDigits: d }) : "—";
    },
    signed(x, d = 2) {
      if (x == null) return "—";
      return (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(Number(x)).toLocaleString("uk-UA", { maximumFractionDigits: d });
    },
    money(x, cur) { return x == null ? "—" : `${JR.fmt.signed(x)} ${cur || ""}`.trim(); },
    dateTime(s) {
      if (!s) return "—";
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
      if (!m) return s;
      return `${m[3]}.${m[2]}.${m[1]}` + (m[4] ? ` ${m[4]}:${m[5]}` : "");
    },
    nowInput() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; },
    bytes(n) { return n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1048576).toFixed(1)} МБ`; },
    sign: (x) => (x > 0 ? "pos" : x < 0 ? "neg" : ""),
  };

  // ---------------------------------------------------------------- сповіщення
  let toasts;
  JR.toast = function (text, kind) {
    toasts = toasts || document.getElementById("jr-toasts");
    const t = el("div", { class: "jr-toast" + (kind ? " is-" + kind : ""), text });
    toasts.append(t);
    setTimeout(() => t.remove(), kind === "error" ? 7000 : 3500);
  };

  // ---------------------------------------------------------------- діалоги
  function modal(build, opts = {}) {
    return new Promise((resolve) => {
      const dlg = el("dialog", { class: "jr-dialog " + (opts.cls || "") , "aria-labelledby": "jr-dlg-title" });
      const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
      dlg.append(build(done, dlg));
      // Подія cancel спливає від поля вибору файлу: коли закриваєш вікно «Відкрити» без вибору, вона не має закривати форму.
      dlg.addEventListener("cancel", (ev) => {
        if (ev.target !== dlg) return;
        ev.preventDefault();
        if (opts.onEscape) opts.onEscape(); else done(null);
      });
      document.body.append(dlg);
      dlg.showModal();
      const first = dlg.querySelector("[data-autofocus]") || dlg.querySelector("input, select, button");
      if (first) first.focus({ preventScroll: true });
    });
  }
  JR.modal = modal;

  JR.confirm = ({ title, text, ok = "Підтвердити", danger = false }) =>
    modal((done) => el("div", { class: "jr-dlg-body" },
      el("h2", { id: "jr-dlg-title", text: title }),
      text ? el("p", { class: "jr-note", text }) : null,
      el("div", { class: "jr-actions" },
        el("button", { type: "button", class: "jr-btn", text: "Скасувати", onclick: () => done(false) }),
        el("button", { type: "button", class: "jr-btn " + (danger ? "is-danger" : "is-primary"), "data-autofocus": "1", text: ok, onclick: () => done(true) }))), { cls: "is-small" });

  JR.prompt = ({ title, label, value = "", ok = "Зберегти", maxlength = 60, hint }) =>
    modal((done) => {
      const input = el("input", { type: "text", value, maxlength: String(maxlength), "data-autofocus": "1", id: "jr-prompt-input" });
      const f = el("form", { class: "jr-dlg-body", onsubmit: (ev) => { ev.preventDefault(); done(input.value.trim()); } },
        el("h2", { id: "jr-dlg-title", text: title }),
        el("div", { class: "jr-field" }, el("label", { for: "jr-prompt-input", text: label }), input, hint ? el("small", { text: hint }) : null),
        el("div", { class: "jr-actions" },
          el("button", { type: "button", class: "jr-btn", text: "Скасувати", onclick: () => done(null) }),
          el("button", { type: "submit", class: "jr-btn is-primary", text: ok })));
      return f;
    }, { cls: "is-small" });

  /** Перемикач «рахувати беззбиткові угоди у Winrate». Налаштування спільне для журналу й бектестів. */
  JR.winrateToggle = function (onChange) {
    const box = el("input", { type: "checkbox", class: "jr-wr-be", checked: window.JL.winrateIncludesBE(), onchange: () => { window.JL.setWinrateIncludesBE(box.checked); onChange(); } });
    return el("label", { class: "jr-check jr-wr-toggle", title: "Вимкнено: winrate = прибуткові ÷ (прибуткові + збиткові). Увімкнено: ділиться на всі угоди, разом з беззбитковими." },
      box, el("span", { text: "Беззбиткові угоди у Winrate" }));
  };

  JR.showError = function (box, err) {
    box.textContent = err && err.message ? err.message : String(err);
    box.hidden = false;
  };

  // ---------------------------------------------------------------- спільні частини екранів
  const icon = window.UI.icon;
  JR.icon = icon;
  JR.reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  JR.narrow = () => !!(window.matchMedia && matchMedia("(max-width: 920px)").matches);
  JR.coarse = () => !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
  JR.plural = (n, one, few, many) => { const t = n % 100, o = n % 10; return `${n} ${t > 10 && t < 20 ? many : o === 1 ? one : o > 1 && o < 5 ? few : many}`; };
  JR.iconBtn = (name, label, onclick, attrs) => el("button", { type: "button", class: "jr-ib", "aria-label": label, title: label, onclick, ...(attrs || {}) }, icon(name));

  /** Закриття панелі кнопкою «Назад» на Android і клавішею Esc. Повертає функцію, яка знімає слухача. */
  JR.onBack = function (fn) {
    let w = null;
    const key = (ev) => { if (ev.key === "Escape" && !ev.defaultPrevented && !document.querySelector("dialog[open]")) fn(); };
    if ("CloseWatcher" in window) { try { w = new window.CloseWatcher(); w.onclose = fn; } catch (e) { w = null; } }
    if (!w) document.addEventListener("keydown", key);
    return () => { if (w) { w.onclose = null; w.destroy(); } else document.removeEventListener("keydown", key); };
  };

  /** Випадне меню: кнопка показує й ховає вже наявний блок. Клік повз нього, Esc або вибір пункту закриває. */
  let openMenu = null;
  JR.menu = function (btn, box) {
    const close = () => { if (box.hidden) return; box.hidden = true; btn.setAttribute("aria-expanded", "false"); openMenu = null; off(); };
    let off = () => {};
    btn.setAttribute("aria-haspopup", "true"); btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!box.hidden) { close(); return; }
      if (openMenu) openMenu.close();
      box.hidden = false; btn.setAttribute("aria-expanded", "true"); openMenu = { box, btn, close };
      off = JR.onBack(() => { close(); btn.focus(); });
    });
    box.addEventListener("click", (ev) => { if (ev.target.closest("button")) close(); });
    return close;
  };
  document.addEventListener("click", (ev) => { if (openMenu && !openMenu.box.contains(ev.target)) openMenu.close(); });

  /** Верх екрана: кнопка бічної панелі (телефон), назва, головна дія й меню «…» з рідкісними діями. */
  JR.head = function ({ title, id, sub, toggle, actions, menu, menuId }) {
    const items = (menu || []).filter(Boolean);
    let more = null;
    if (items.length) {
      const box = el("div", { class: "jr-menu", id: menuId || "jr-menu", hidden: true }, items);
      const btn = JR.iconBtn("more", "Ще дії", null, { id: (menuId || "jr-menu") + "-btn", "aria-controls": menuId || "jr-menu" });
      JR.menu(btn, box);
      more = el("div", { class: "menu-wrap" }, btn, box);
    }
    return el("header", { class: "jr-head" },
      toggle ? JR.iconBtn("menu", toggle.label, () => JR.side(), { id: toggle.id, class: "jr-ib jr-only-narrow", "aria-controls": toggle.controls }) : null,
      el("div", { class: "jr-title" }, el("h1", { id, text: title }), sub ? el("p", { class: "jr-dim", text: sub }) : null),
      ...(actions || []), more);
  };
  JR.menuItem = (text, onclick, attrs) => el("button", { type: "button", class: "jr-mi", text, onclick, ...(attrs || {}) });

  /** Бічна панель на телефоні (висувається зліва). На комп'ютері вона завжди на місці. */
  let sideOff = null;
  JR.side = function (on) {
    const open = document.body.classList.toggle("jr-side-open", on);
    if (sideOff) { sideOff(); sideOff = null; }
    if (open) sideOff = JR.onBack(() => JR.side(false));
    return open;
  };

  // ---------------------------------------------------------------- рух
  /** Число дораховується від попереднього значення до нового. */
  JR.count = function (node, to, text) {
    const from = node._v == null ? 0 : node._v, id = (node._c = (node._c || 0) + 1);
    node._v = to;
    if (to == null || from === to || JR.reduced() || document.hidden) { node.textContent = text(to); return node; }
    const t0 = performance.now(), step = (now) => {
      if (node._c !== id) return;
      const p = Math.min(1, Math.max(0, (now - t0) / 520)), k = 1 - Math.pow(1 - p, 4);
      node.textContent = p < 1 ? text(from + (to - from) * k) : text(to);
      if (p < 1) requestAnimationFrame(step);
    };
    node.textContent = text(to);              // справжнє значення одразу в розмітці: якщо кадрів не буде, воно лишиться
    requestAnimationFrame(step);
    return node;
  };
  /** Плавна зміна вмісту там, де браузер це вміє. */
  JR.swap = function (fn) {
    if (document.startViewTransition && !JR.reduced() && !document.hidden) { try { const t = document.startViewTransition(fn); for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => {}); return; } catch (e) { /* без переходу */ } }
    fn();
  };

  /* Повзунок у перемикачах: сам з'являється в кожному .jr-seg, .seg і .theme та переїжджає до вибраного пункту. */
  const SEG = ".jr-seg, .seg, .theme";
  const segRO = window.ResizeObserver ? new ResizeObserver((list) => { for (const x of list) placeSeg(x.target); }) : null;
  function placeSeg(s) {
    const inp = s.querySelector("input:checked"), th = s.querySelector(":scope > .th"), lab = inp && inp.closest("label");
    if (!th) return;
    if (!lab || !lab.offsetWidth) { th.style.opacity = "0"; return; }
    th.style.opacity = ""; th.style.width = lab.offsetWidth + "px"; th.style.height = lab.offsetHeight + "px"; th.style.transform = `translate(${lab.offsetLeft}px, ${lab.offsetTop}px)`;
    if (!s.classList.contains("is-live")) requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add("is-live")));
  }
  let segRaf = 0;
  const segScan = () => { segRaf = 0; for (const s of document.querySelectorAll(SEG)) { if (s.querySelector(":scope > .th")) continue; s.prepend(el("i", { class: "th", "aria-hidden": "true" })); if (segRO) segRO.observe(s); placeSeg(s); } };
  new MutationObserver(() => { if (!segRaf) segRaf = requestAnimationFrame(segScan); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("change", (ev) => { const s = ev.target.closest && ev.target.closest(SEG); if (s) placeSeg(s); });
  document.addEventListener("themechange", () => document.querySelectorAll(".theme").forEach(placeSeg));

  // ---------------------------------------------------------------- маленькі прев'ю скріншотів
  /* У списку лежать зменшені копії (112 × 72), а не великі файли: так довгий журнал не з'їдає пам'ять телефона. */
  const thumbs = new Map();
  let queue = Promise.resolve();
  const seen = window.IntersectionObserver ? new IntersectionObserver((list) => { for (const x of list) if (x.isIntersecting) { seen.unobserve(x.target); x.target._load(); } }, { rootMargin: "300px" }) : null;
  JR.thumb = function (media) {
    const m = media.find((x) => x.mime.startsWith("image/")) || media[0];
    if (!m) return el("span", { class: "jr-tm is-empty" });
    if (!m.mime.startsWith("image/") || !m.url) return el("span", { class: "jr-tm is-video", text: "▶" });
    const img = el("img", { alt: "", width: "56", height: "36" }), box = el("span", { class: "jr-tm" }, img);
    if (thumbs.has(m.id)) { img.src = thumbs.get(m.id); return box; }
    box._load = () => { queue = queue.then(async () => {
      try {
        const src = new Image(); src.src = m.url; await src.decode();
        const c = document.createElement("canvas"), w = src.naturalWidth, h = src.naturalHeight, k = Math.max(112 / w, 72 / h);
        c.width = 112; c.height = 72;
        c.getContext("2d").drawImage(src, (112 - w * k) / 2, (72 - h * k) / 2, w * k, h * k);
        thumbs.set(m.id, c.toDataURL("image/jpeg", 0.8));
        img.src = thumbs.get(m.id);
      } catch (e) { img.src = m.url; }
    }); };
    if (seen) seen.observe(box); else box._load();
    return box;
  };

  /** Крива результату без осей: маленька, для підсумку. values починаються з першої угоди, нуль додається сам. */
  JR.spark = function (values, cls) {
    const NS = "http://www.w3.org/2000/svg", c = [0, ...values], mx = Math.max(...c), mn = Math.min(...c), k = mx - mn || 1;
    const X = (i) => ((i / Math.max(1, c.length - 1)) * 100).toFixed(2), Y = (v) => (((mx - v) / k) * 92 + 4).toFixed(2);
    const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v); return n; };
    const pts = c.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    const s = mk("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", class: "jr-spark " + (cls || ""), "aria-hidden": "true" });
    s.append(mk("polygon", { points: `0,${Y(0)} ${pts} 100,${Y(0)}` }), mk("line", { x1: 0, x2: 100, y1: Y(0), y2: Y(0) }), mk("polyline", { points: pts }));
    return s;
  };

  /** Велика крива результату з підказкою під курсором. points: [{v, tip}], opts: {left, right, label, digits}. */
  JR.chart = function (points, opts) {
    const NS = "http://www.w3.org/2000/svg", mk = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v); if (text != null) n.textContent = text; return n; };
    const wrap = el("div", { class: "jr-chart", role: "img", "aria-label": opts.label }), tip = el("div", { class: "jr-tip", hidden: true });
    const vals = [0, ...points.map((p) => p.v || 0)];
    let lo = Math.min(...vals), hi = Math.max(...vals), first = true;
    if (hi === lo) { hi += 1; lo -= 1; }
    // «круглі» поділки: 1, 2 або 5 на степінь десяти
    const raw = (hi - lo) / 4, pow = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 5, 10].map((x) => x * pow).find((x) => x >= raw);
    const ticks = []; for (let t = Math.ceil(lo / st) * st; t <= hi + 1e-9; t += st) ticks.push(Math.abs(t) < 1e-9 ? 0 : t);
    const span = hi - lo; hi += span * 0.05; lo -= span * 0.05;
    const tickText = (t) => `${t > 0 ? "+" : t < 0 ? "−" : ""}${JR.fmt.num(Math.abs(t), 2)}`, G = 10 + Math.max(...ticks.map((t) => tickText(t).length)) * 8;   // місце праворуч під підписи
    wrap.append(tip);
    const draw = () => {
      wrap.querySelectorAll("svg").forEach((n) => n.remove());
      const W = Math.max(260, wrap.clientWidth), H = W < 520 ? 190 : 250, B = 26, n = vals.length;
      const x = (i) => (i / Math.max(1, n - 1)) * (W - G - 4) + 2, y = (v) => 6 + (1 - (v - lo) / (hi - lo)) * (H - 6 - B);
      const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, "aria-hidden": "true", class: first ? "" : "is-still" }); first = false;
      for (const t of ticks) svg.append(mk("line", { x1: 0, x2: W - G, y1: y(t), y2: y(t), class: t ? "jr-grid-l" : "jr-zero" }), mk("text", { x: W, y: y(t) + 4.5, "text-anchor": "end", class: "jr-axis" }, tickText(t)));
      const line = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
      const g = mk("g", { class: "jr-draw" });
      g.append(mk("path", { d: `${line} L${x(n - 1).toFixed(1)} ${y(0).toFixed(1)} L${x(0).toFixed(1)} ${y(0).toFixed(1)} Z`, class: "jr-area" }), mk("path", { d: line, class: "jr-line", fill: "none" }));
      const dot = mk("circle", { r: 4.5, class: "jr-dot" }); dot.style.display = "none";
      svg.append(g, mk("text", { x: 0, y: H - 6, class: "jr-axis" }, opts.left), mk("text", { x: W - G, y: H - 6, "text-anchor": "end", class: "jr-axis" }, opts.right), dot);
      svg.addEventListener("pointermove", (ev) => {
        const r = svg.getBoundingClientRect(), i = Math.max(1, Math.min(n - 1, Math.round(((ev.clientX - r.left) / (W - G)) * (n - 1)))), p = points[i - 1];
        dot.style.display = ""; dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(vals[i]));
        tip.hidden = false; tip.textContent = p.tip;
        tip.style.left = Math.min(Math.max(x(i) - tip.offsetWidth / 2, 0), Math.max(0, W - tip.offsetWidth)) + "px"; tip.style.top = Math.max(y(vals[i]) - tip.offsetHeight - 12, 0) + "px";
      });
      svg.addEventListener("pointerleave", () => { tip.hidden = true; dot.style.display = "none"; });
      wrap.prepend(svg);
    };
    requestAnimationFrame(draw);
    if (window.ResizeObserver) { let w = 0; new ResizeObserver(() => { if (wrap.clientWidth && wrap.clientWidth !== w) { const was = w; w = wrap.clientWidth; if (was) draw(); } }).observe(wrap); }
    return wrap;
  };

  /** Показник: підпис, число, пояснення. */
  JR.kpi = (label, value, hint, sign, id) => el("div", { class: "jr-kpi", id: id || null }, el("span", { class: "jr-kpi-l", text: label }),
    el("strong", { class: "jr-kpi-v" + (sign ? " " + sign : ""), text: value }), hint ? el("span", { class: "jr-kpi-h", text: hint }) : null);

  /** Перемикач із кількох варіантів. options: [[значення, підпис], ...] */
  JR.seg = (name, label, options, value, onChange, attrs) => el("div", { class: "jr-seg", role: "radiogroup", "aria-label": label, ...(attrs || {}) }, options.map(([v, t]) =>
    el("label", null, el("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onChange(v) }), el("span", { text: t }))));

  /** Рядки «плюс праворуч, мінус ліворуч». rows: [{name, sub, value, text}] */
  JR.bars = function (rows, opts = {}) {
    const mx = Math.max(1e-9, ...rows.map((r) => Math.abs(r.value || 0)));
    return el("ul", { class: "jr-bars", id: opts.id || null }, rows.map((r, i) => {
      const bar = el("i", { class: JR.fmt.sign(r.value) || "zero" });
      bar.style.setProperty("--w", String(Math.abs(r.value || 0) / mx)); bar.style.setProperty("--i", String(Math.min(i, 12)));
      return el("li", null, el("span", { class: "jr-bn" }, el("b", { text: r.name }), el("small", { text: r.sub }), r.sub2 ? el("small", { text: r.sub2 }) : null),
        el("span", { class: "jr-bt", "aria-hidden": "true" }, bar), el("strong", { class: "jr-num " + JR.fmt.sign(r.value), text: r.text }));
    }));
  };

  // ---------------------------------------------------------------- завантаження даних
  JR.loadMeta = async () => { JR.state.meta = await JR.api.get("/meta"); return JR.state.meta; };
  JR.loadJournals = async () => { JR.state.journals = (await JR.api.get("/journals")).journals; return JR.state.journals; };
  JR.currentJournal = () => JR.state.journals.find((j) => j.id === JR.state.current) || null;
  JR.marketLabel = (id) => ((JR.state.meta && JR.state.meta.markets.find((m) => m.id === id)) || { label: id }).label;
})();
