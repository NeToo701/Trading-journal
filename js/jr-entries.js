/* Журнал: підсумок і список записів за місяцями, панель угоди збоку, форма запису в три кроки, файли, перегляд фото й відео. */
(function () {
  "use strict";
  const JR = window.JR;
  const { el, fmt, state } = JR;
  const $ = (s, r) => (r || document).querySelector(s);
  const PAGE = 50;
  const OUTCOMES = [["", "Усі статуси"], ["win", "Прибуткові"], ["loss", "Збиткові"], ["be", "Беззбиток"], ["open", "Відкриті"]];
  const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
  const MONTHS_G = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
  const DOW = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"], DOW_L = ["Неділя", "Понеділок", "Вівторок", "Середа", "Четвер", "П'ятниця", "Субота"];

  const E = (JR.entries = {});
  const NONE = { q: "", outcome: "", direction: "", from: "", to: "" };
  let filters = { ...NONE };
  let loaded = [], total = 0, months = [], timer = null, seq = 0, fresh = null, more = false;

  const visibleFields = () => state.fields.filter((f) => !f.hidden);
  const tableFields = () => state.fields.filter((f) => f.table && !f.hidden && f.type !== "media" && f.type !== "longtext");
  const mediaFields = () => state.fields.filter((f) => f.type === "media" && !f.hidden);
  const rOf = (d) => (d.r != null ? Number(d.r) : JR.fields.calcR(d));
  const parts = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(s || ""); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], t: m[4] || "", w: new Date(+m[1], +m[2] - 1, +m[3]).getDay() } : null; };
  const longDate = (s) => { const p = parts(s); return p ? `${DOW_L[p.w]}, ${p.d} ${MONTHS_G[p.m]} ${p.y}${p.t ? ", " + p.t : ""}` : "Без дати"; };

  // ---------------------------------------------------------------- екран «Записи»
  E.render = function (root) {
    const search = el("input", { type: "search", id: "jr-q", placeholder: "Пошук: інструмент, сетап, нотатка", value: filters.q, "aria-label": "Пошук", autocomplete: "off" });
    const status = el("select", { "aria-label": "Статус", id: "jr-f-status" }, OUTCOMES.map(([v, t]) => el("option", { value: v, selected: v === filters.outcome, text: t })));
    const dir = el("select", { "aria-label": "Напрямок" }, [["", "Лонг і шорт"], ["Лонг", "Лонг"], ["Шорт", "Шорт"]].map(([v, t]) => el("option", { value: v, selected: v === filters.direction, text: t })));
    const from = el("input", { type: "date", "aria-label": "Від", value: filters.from });
    const to = el("input", { type: "date", "aria-label": "До", value: filters.to });
    const quick = el("div", { class: "jr-seg", role: "radiogroup", "aria-label": "Які угоди показати" }, [["", "Усі"], ["win", "Прибуткові"], ["loss", "Збиткові"]].map(([v, t]) =>
      el("label", null, el("input", { type: "radio", name: "jr-quick", value: v, checked: filters.outcome === v, onchange: () => { status.value = v; reload(); } }), el("span", { text: t }))));
    const badge = el("span", { class: "jr-cnt", hidden: true });
    const btn = el("button", { type: "button", class: "jr-btn", id: "jr-filters-btn", "aria-expanded": String(more), "aria-controls": "jr-more-filters" }, JR.icon("filter"), el("span", { text: "Фільтри" }), badge);
    const row = el("div", { class: "jr-filters", id: "jr-more-filters", hidden: !more }, status, dir,
      el("label", { class: "jr-range" }, el("span", { text: "Від" }), from), el("label", { class: "jr-range" }, el("span", { text: "До" }), to),
      el("button", { type: "button", class: "jr-btn is-quiet", id: "jr-reset", text: "Скинути", onclick: () => { filters = { ...NONE }; E.render(root); } }));
    btn.addEventListener("click", () => { more = !more; row.hidden = !more; btn.setAttribute("aria-expanded", String(more)); });
    const sync = () => {
      const n = [filters.direction, filters.from, filters.to, ["be", "open"].includes(filters.outcome)].filter(Boolean).length;
      badge.textContent = String(n); badge.hidden = !n;
      const r = quick.querySelector(`input[value="${filters.outcome}"]`);
      if (r) r.checked = true; else quick.querySelectorAll("input").forEach((x) => { x.checked = false; });
      quick.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const reload = () => { filters = { q: search.value.trim(), outcome: status.value, direction: dir.value, from: from.value, to: to.value }; sync(); load(true); };
    search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(reload, 300); });
    for (const n of [status, dir, from, to]) n.addEventListener("change", reload);
    root.replaceChildren(
      el("div", { id: "jr-sum" }),
      el("div", { class: "jr-toolbar", id: "jr-bar" }, search, quick, btn), row,
      el("div", { class: "jr-error", id: "jr-list-error", role: "alert", hidden: true }),
      el("div", { class: "jr-list", id: "jr-list", "aria-live": "polite" }),
      el("div", { class: "jr-more" }, el("button", { type: "button", class: "jr-btn", id: "jr-more", hidden: true, text: "Показати ще", onclick: () => load(false) })));
    sync(); summary(); load(true);
  };

  /** Після будь-якої зміни записів: список, підсумок, лічильники й відкрита панель. */
  function changed() { load(true); summary(); if ($("#jr-stat-body")) JR.stats.refresh(); if ($("#jr-rv-body")) JR.review.refresh(); JR.refreshCounts(); if (E.current != null) show(E.current, true); }

  // ---- підсумок журналу
  async function summary() {
    const box = $("#jr-sum"), j = JR.currentJournal();
    if (!box) return;
    let st;
    try { st = await JR.api.get(`/journals/${j.id}/stats?group=month`); } catch (e) { return; }
    if (!box.isConnected || JR.currentJournal() !== j && JR.currentJournal().id !== j.id) return;
    const s = st.summary, inR = s.r != null, inMoney = !inR && s.pnl != null;
    $("#jr-bar").hidden = !j.entries && !st.undated && !s.trades && !s.open_trades;
    if (!s.trades) { box.replaceChildren(); return; }
    const total = inR ? s.r : inMoney ? s.pnl : s.pct, dd = inR ? s.max_drawdown_r : inMoney ? s.max_drawdown : s.max_drawdown_pct;
    const unit = inR ? "R" : inMoney ? j.currency : "%", text = (x) => (x == null ? "—" : `${fmt.signed(x, inMoney ? 0 : 1)} ${unit}`);
    let nd = box.firstElementChild;
    if (!nd) {
      const item = (id, label, cls) => el("div", { class: cls || null }, el("p", { text: label }), el("strong", { id: "jr-s-" + id }));
      nd = el("section", { class: "jr-sum", "aria-label": "Підсумок журналу" }, item("total", "", "is-main"), item("wr", "Winrate"), item("pf", "Профіт-фактор"), item("dd", "Макс. просадка", "is-dd"), el("div", { class: "jr-sum-c" }));
      box.replaceChildren(nd);
    }
    $("p", nd).textContent = `Результат, ${JR.plural(s.trades, "угода", "угоди", "угод")}`;
    const t = $("#jr-s-total"); t.className = fmt.sign(total);
    JR.count(t, total, text);
    JR.count($("#jr-s-wr"), s.win_rate, (x) => (x == null ? "—" : `${fmt.num(x, 1)}%`));
    $("#jr-s-wr").title = s.wr_base === s.trades ? `${s.wins} з ${s.trades}` : `${s.wins} з ${s.wr_base}, без беззбиткових`;
    $("#jr-s-pf").textContent = s.profit_factor == null ? "—" : fmt.num(s.profit_factor);
    $("#jr-s-dd").textContent = dd ? `−${fmt.num(dd, inMoney ? 0 : 1)} ${unit}` : "—";
    const c = $(".jr-sum-c", nd);
    c.replaceChildren(st.equity.length > 1 ? JR.spark(st.equity.map((p) => (inR ? p.r : inMoney ? p.pnl : p.pct)), c.firstChild ? "is-still" : "") : "");
  }

  async function load(reset) {
    const list = $("#jr-list");
    if (!list) return;
    const my = ++seq;
    const j = JR.currentJournal();
    const offset = reset ? 0 : loaded.length;
    const qs = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    for (const k of ["q", "outcome", "direction", "from", "to"]) if (filters[k]) qs.set(k, filters[k]);
    try {
      const data = await JR.api.get(`/journals/${j.id}/entries?${qs}`);
      if (my !== seq) return;
      $("#jr-list-error").hidden = true;
      loaded = reset ? data.entries : loaded.concat(data.entries);
      total = data.total; months = data.months;
      paint();
    } catch (e) {
      if (my === seq) JR.showError($("#jr-list-error"), e);
    }
  }

  // ---- стовпці: ті, що ввімкнені в «Поля журналу» → «У таблиці»; напрямок стоїть біля інструмента, гроші й відсотки в одному стовпці
  function columns(j) {
    const tf = tableFields(), has = new Set(tf.map((f) => f.key)), out = [];
    const cap = Math.min(5, Math.max(1, ...loaded.map((e) => Math.abs(rOf(e.data) || 0))));
    const money = (v) => el("span", { class: "jr-num", text: `${fmt.signed(v)} ${j.currency}` });
    let mon = false;
    for (const f of tf) {
      if (f.key === "opened_at") out.push(["c-dt", f.label, (e) => { const p = parts(e.data.opened_at); return p ? [`${p.d} ${DOW[p.w]}`, el("small", { text: p.t })] : "—"; }]);
      else if (f.key === "symbol") out.push(["c-sy", f.label, (e) => [el("b", { text: e.data.symbol || "Без назви" }), has.has("direction") && e.data.direction ? [" ", JR.fields.dir(e.data.direction)] : null, el("small", { class: "jr-phone", text: [e.data.direction, has.has("setup") ? e.data.setup : null].filter(Boolean).join(", ") })]]);
      else if (f.key === "direction" && has.has("symbol")) continue;
      else if (f.key === "setup") out.push(["c-su", f.label, (e) => e.data.setup || el("span", { class: "jr-dim", text: "—" })]);
      else if (f.key === "r") out.push(["c-r", f.label, (e) => {
        const r = rOf(e.data);
        if (r == null) {                                                   // без R: у вузькому списку, де стовпця з грошима немає, показуємо гроші або відсотки
          const d = e.data, v = d.pnl != null ? d.pnl : d.pct;
          return [el("span", { class: "jr-dim jr-full", text: "—" }), el("strong", { class: "jr-alt jr-num " + fmt.sign(v), text: d.pnl != null ? `${fmt.signed(d.pnl)} ${j.currency}` : d.pct != null ? `${fmt.signed(d.pct)}%` : "—" })];
        }
        const bar = el("i", { class: fmt.sign(r) || "zero" }); bar.style.setProperty("--w", String(Math.min(Math.abs(r), r < 0 ? cap / 2 : cap) / cap));
        return [el("span", { class: "jr-rb", "aria-hidden": "true" }, bar), el("strong", { class: "jr-num " + fmt.sign(r), text: `${fmt.signed(r)} R` })];
      }]);
      else if (f.key === "pnl" || f.key === "pct") {
        if (mon) continue; mon = true;
        const two = has.has("pnl") && has.has("pct");
        out.push(["c-mon", has.has("pnl") ? state.fields.find((x) => x.key === "pnl").label : f.label, (e) => {
          const d = e.data, p = d.pct != null && has.has("pct") ? `${fmt.signed(d.pct)}%` : null;
          return has.has("pnl") ? [d.pnl != null ? money(d.pnl) : el("span", { class: "jr-dim", text: "—" }), two && p ? el("small", { text: p }) : null] : p || el("span", { class: "jr-dim", text: "—" });
        }]);
      } else if (f.key === "outcome") out.push(["c-out", f.label, (e) => (e.data.outcome ? JR.fields.display(f, e.data.outcome) : el("span", { class: "jr-dim", text: "—" }))]);
      else out.push(["c-x", f.label, (e) => JR.fields.display(f, e.data[f.key], { currency: j.currency })]);
    }
    out.push(["c-tm", "Файли", (e) => (e.media.length ? [JR.thumb(e.media), e.media.length > 1 ? el("small", { text: `+${e.media.length - 1}`, title: `Файлів: ${e.media.length}` }) : null] : el("span", { class: "jr-tm is-empty", title: "Файлів немає" }))]);
    return out;
  }

  function paint() {
    const list = $("#jr-list"), j = JR.currentJournal();
    if (!list) return;
    const filtered = Object.values(filters).some(Boolean);
    if (!loaded.length) {
      list.replaceChildren(el("div", { class: "jr-empty" },
        el("h3", { text: filtered ? "Нічого не знайдено" : "У цьому журналі ще немає записів" }),
        el("p", { text: filtered ? "Зміни або скинь фільтри." : "Додай першу угоду або нотатку: дата входу вже підставлена, решту полів можна залишити порожніми." }),
        filtered ? null : el("button", { type: "button", class: "jr-btn is-primary", id: "jr-first", onclick: () => E.edit(null) }, JR.icon("plus"), "Новий запис")));
    } else {
      const cols = columns(j), sums = new Map(months.map((m) => [m.key, m]));
      const body = [];
      let key = null;
      for (const e of loaded) {
        const k = String(e.data.opened_at || "").slice(0, 7);
        if (k !== key) { key = k; body.push(monthRow(sums.get(k), k, cols.length, j)); }
        const tr = el("tr", { class: "jr-row" + (e.id === fresh ? " is-fresh" : ""), tabindex: "0", "data-id": String(e.id), role: "button", "aria-current": e.id === E.current ? "true" : null, "aria-label": `Відкрити запис від ${fmt.dateTime(e.data.opened_at)}` },
          cols.map(([cls, , cell]) => el("td", { class: cls }, [].concat(cell(e)).flat())));
        tr.addEventListener("click", () => (E.current === e.id && !JR.narrow() ? E.close() : show(e.id)));
        tr.addEventListener("dblclick", () => E.edit(e.id));
        tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); show(e.id); } });
        body.push(tr);
      }
      const wrap = el("div", { class: "jr-table-wrap" }, el("table", { class: "jr-table jr-entries" + (cols.some(([c]) => c === "c-r") ? "" : " no-r") },
        el("thead", null, el("tr", null, cols.map(([cls, label]) => el("th", { scope: "col", class: cls, text: label })))), el("tbody", null, body)));
      const keep = $(".jr-table-wrap", list), left = keep ? keep.scrollLeft : 0;
      list.replaceChildren(tableNav(wrap), wrap, el("p", { class: "jr-count", text: `Показано ${loaded.length} із ${total}` }));
      wrap.scrollLeft = left; fresh = null;
    }
    const btn = $("#jr-more");
    if (btn) btn.hidden = loaded.length >= total;
  }

  function monthRow(m, key, span, j) {
    const name = /^\d{4}-\d{2}$/.test(key) ? `${MONTHS[+key.slice(5) - 1]} ${key.slice(0, 4)}` : "Без дати";
    const v = m && (m.r != null ? [m.r, `${fmt.signed(m.r)} R`] : m.pnl != null ? [m.pnl, `${fmt.signed(m.pnl)} ${j.currency}`] : m.pct != null ? [m.pct, `${fmt.signed(m.pct)}%`] : null);
    return el("tr", { class: "jr-mrow" }, el("th", { scope: "rowgroup", colspan: String(span) }, el("div", null, el("h2", { text: name }),
      m ? el("span", { text: `${JR.plural(m.count, "запис", "записи", "записів")}${m.win_rate != null ? `, winrate ${fmt.num(m.win_rate, 0)}%` : ""}` }) : null,
      v ? el("strong", { class: "jr-num " + fmt.sign(v[0]), text: v[1], title: "Підсумок місяця за датою входу" }) : null)));
  }

  /* Кнопки над таблицею: прокрутити її вбік до кінця й назад. Повзунок прокрутки таблиці стоїть під нею, а при багатьох угодах
     до нього довго гортати сторінку. Показуються лише тоді, коли таблиця ширша за екран. */
  function tableNav(wrap) {
    const smooth = () => (JR.reduced() ? "auto" : "smooth");
    const start = el("button", { type: "button", class: "jr-btn is-quiet", id: "jr-scroll-start", text: "« На початок", onclick: () => wrap.scrollTo({ left: 0, behavior: smooth() }) });
    const end = el("button", { type: "button", class: "jr-btn is-quiet", id: "jr-scroll-end", text: "На кінець »", onclick: () => wrap.scrollTo({ left: wrap.scrollWidth, behavior: smooth() }) });
    const node = el("div", { class: "jr-table-nav", id: "jr-table-nav", role: "group", "aria-label": "Прокрутка таблиці вбік", hidden: true },
      start, el("span", { class: "jr-dim jr-table-nav-hint", text: "Таблиця ширша за екран" }), end);
    const update = () => {
      const max = wrap.scrollWidth - wrap.clientWidth;
      wrap.classList.toggle("is-over", max > 2);          // без прокрутки вбік назви місяців липнуть до верху екрана
      node.hidden = max <= 2;
      start.disabled = wrap.scrollLeft <= 1;
      end.disabled = wrap.scrollLeft >= max - 1;
    };
    wrap.addEventListener("scroll", update, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(update).observe(wrap); else window.addEventListener("resize", update);
    requestAnimationFrame(update);
    return node;
  }

  // ---------------------------------------------------------------- панель угоди
  /* Перегляд запису збоку (на телефоні на весь екран): скріншоти, результат, цифри, нотатки й швидкі питання. Список лишається на місці.
     Змінити решту полів можна кнопкою «Редагувати». */
  E.current = null;
  let offBack = null, dtSeq = 0;
  const pane = () => $("#jr-detail");
  E.close = function () {
    if (offBack) { offBack(); offBack = null; }
    if (E.current == null) return;
    const id = E.current; E.current = null; dtSeq++;
    pane().classList.remove("is-open"); pane().inert = true;
    document.body.classList.remove("jr-detail-open");
    const row = $(`.jr-row[data-id="${id}"]`);
    document.querySelectorAll(".jr-row[aria-current]").forEach((r) => r.removeAttribute("aria-current"));
    if (row && pane().contains(document.activeElement)) row.focus({ preventScroll: true });
  };
  E.open = (id) => show(id);

  async function show(id, quiet) {
    const my = ++dtSeq, box = pane();
    let entry, cfg;
    try { [{ entry }, { config: cfg }] = await Promise.all([JR.api.get(`/entries/${id}`), JR.api.get(`/journals/${JR.currentJournal().id}/review-config`)]); } catch (e) { if (!quiet) JR.toast(e.message, "error"); E.close(); return; }
    if (my !== dtSeq) return;
    const opening = E.current == null, same = E.current === id;
    E.current = id;
    const top = same ? $(".jr-dt", box).scrollTop : 0;
    box.replaceChildren(detail(entry, JR.currentJournal(), cfg));
    $(".jr-dt", box).scrollTop = top;
    if (!same && !opening && !JR.reduced()) $(".jr-dt-in", box).classList.add("is-new");
    box.classList.add("is-open"); box.inert = false;
    document.body.classList.add("jr-detail-open");
    if (!offBack) offBack = JR.onBack(() => { offBack = null; E.close(); });
    document.querySelectorAll(".jr-row").forEach((r) => { if (+r.dataset.id === id) r.setAttribute("aria-current", "true"); else r.removeAttribute("aria-current"); });
    if (!quiet && JR.narrow()) $("#jr-dt-close").focus({ preventScroll: true });
  }
  function step(d) {
    const i = loaded.findIndex((e) => e.id === E.current) + d;
    if (i < 0 || !loaded[i]) return;
    show(loaded[i].id);
    const row = $(`.jr-row[data-id="${loaded[i].id}"]`);
    if (row && !JR.narrow()) row.scrollIntoView({ block: "nearest" });
  }
  document.addEventListener("keydown", (ev) => {
    if (E.current == null || ev.defaultPrevented || document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target.tagName || ""))) return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); step(ev.key === "ArrowDown" ? 1 : -1); }
  });

  /** Вихід коротко: того самого дня лише час, інакше дата й час; поруч скільки тривала угода. */
  function closedText(d) {
    const a = parts(d.opened_at), b = parts(d.closed_at);
    if (!b) return [fmt.dateTime(d.closed_at)];
    const same = a && a.y === b.y && a.m === b.m && a.d === b.d, min = a && a.t && b.t ? Math.round((new Date(d.closed_at) - new Date(d.opened_at)) / 60000) : 0;
    const dur = min <= 0 ? "" : min < 60 ? `${min} хв` : min < 1440 ? `${Math.floor(min / 60)} год${min % 60 ? ` ${min % 60} хв` : ""}` : `${Math.floor(min / 1440)} дн${Math.floor((min % 1440) / 60) ? ` ${Math.floor((min % 1440) / 60)} год` : ""}`;
    return [same && b.t ? b.t : `${b.d} ${MONTHS_G[b.m]}${b.t ? ", " + b.t : ""}`, dur ? el("small", { text: `через ${dur}` }) : null];
  }
  const QUICK = ["by_rules", "tp_after_stop", "re_enter"];                 // питання, на які зручно відповісти прямо в панелі
  const IN_HEAD = new Set(["opened_at", "symbol", "direction", "r", "pnl", "pct", "outcome", ...QUICK]);
  function detail(entry, j, cfg) {
    const d = entry.data, r = rOf(d), vis = visibleFields(), out = window.JL.stats.effectiveOutcome(d);
    const i = loaded.findIndex((e) => e.id === entry.id);
    // питання розбору типово сховані з форми, але в панелі вони є, якщо стоять у «Налаштувати розбір» → «Питання по угоді»
    const get = (k) => state.fields.find((f) => f.key === k && (!f.hidden || cfg.pos_fields.some((p) => p.key === k && p.visible)));
    const nav = (dd, name, label) => JR.iconBtn(name, label, () => step(dd), { disabled: i < 0 || !loaded[i + dd] });
    const media = entry.media, imgs = [...media].sort((a, b) => (b.mime.startsWith("image/") ? 1 : 0) - (a.mime.startsWith("image/") ? 1 : 0));
    const shot = (m, cls) => el("button", { type: "button", class: cls, "aria-label": `Відкрити ${m.name}`, onclick: () => E.lightbox(media, m.id) },
      m.mime.startsWith("video/") ? el("video", { src: m.url + "#t=0.1", preload: "metadata", muted: true, "aria-hidden": "true" }) : el("img", { src: m.url, alt: m.name }),
      m.mime.startsWith("video/") ? el("span", { class: "jr-play", "aria-hidden": "true", text: "▶" }) : null);
    const main = r != null ? [r, `${fmt.signed(r)} R`] : d.pnl != null ? [d.pnl, `${fmt.signed(d.pnl)} ${j.currency}`] : d.pct != null ? [d.pct, `${fmt.signed(d.pct)}%`] : null;
    const extra = [r != null && d.pnl != null ? `${fmt.signed(d.pnl)} ${j.currency}` : null, main && d.pct != null && (r != null || d.pnl != null) ? `${fmt.signed(d.pct)}%` : null].filter(Boolean);
    const rr = d.rr != null ? null : JR.fields.calcRR(d);
    const facts = [], tags = [], blocks = [];
    for (const f of vis) {
      const v = f.key === "rr" && rr != null ? rr : d[f.key];
      if (IN_HEAD.has(f.key) || f.type === "media" || v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
      if (f.type === "longtext") blocks.push(el("section", { class: "jr-dt-b" }, el("h3", { text: f.label }), el("p", { class: "jr-dt-text", text: v })));
      else if (f.key === "closed_at") facts.push(el("div", null, el("dt", { text: f.label }), el("dd", null, ...closedText(d))));
      else {
        const wide = Array.isArray(v) ? v.join("").length > 12 : String(v).length > 22;
        (wide ? tags : facts).push(el("div", { class: wide ? "is-wide" : null }, el("dt", { text: f.label }), el("dd", null, JR.fields.display(f, v, { currency: j.currency }))));
      }
    }
    facts.push(...tags);                                                   // довгі значення в кінці, щоб у сітці не було дірок
    const status = el("span", { class: "jr-rv-status", role: "status" });
    const save = async (ch) => {
      const next = { ...d };
      for (const [k, v] of Object.entries(ch)) { if (v == null) delete next[k]; else next[k] = v; }
      try {
        const saved = (await JR.api.put(`/entries/${entry.id}`, { data: next })).entry;
        for (const k of Object.keys(d)) delete d[k];
        Object.assign(d, saved.data);
        const l = loaded.find((e) => e.id === entry.id); if (l) l.data = saved.data;
        status.textContent = "Збережено"; status.classList.remove("is-bad");
      } catch (e) { status.textContent = e.message; status.classList.add("is-bad"); }
    };
    const qs = out && out !== "open" ? QUICK.map(get).filter((f) => f && f.type === "select" && (f.key !== "tp_after_stop" || out === "loss")).map((f) => JR.review.question(f, entry, d, save)) : [];
    return el("div", { class: "jr-dt" }, el("div", { class: "jr-dt-in" },
      el("header", { class: "jr-dt-h" }, el("h2", null, el("span", null, d.symbol || "Запис", d.direction ? [" ", JR.fields.dir(d.direction)] : null), el("small", { text: longDate(d.opened_at) })),
        nav(1, "left", "Старіший запис"), nav(-1, "right", "Новіший запис"), JR.iconBtn("x", "Закрити", () => E.close(), { id: "jr-dt-close" })),
      imgs.length ? el("div", { class: "jr-dt-shots" }, shot(imgs[0], "jr-dt-shot"), imgs.length > 1 ? el("div", { class: "jr-dt-more" }, imgs.slice(1).map((m) => shot(m, "jr-dt-mini"))) : null) : null,
      el("div", { class: "jr-dt-big" }, main ? el("strong", { class: fmt.sign(main[0]), id: "jr-dt-main", text: main[1] }) : el("strong", { class: "jr-dim", id: "jr-dt-main", text: out === "open" ? "Відкрита" : "Без результату" }),
        extra.length ? el("span", { text: extra.join(", ") }) : null, d.outcome && main ? el("span", { class: "jr-dt-out", text: d.outcome }) : null),
      ladder(d),
      facts.length ? el("dl", { class: "jr-facts" }, facts) : null,
      blocks,
      qs.length ? el("section", { class: "jr-dt-b jr-dt-q" }, qs, status) : null,
      el("div", { class: "jr-dt-foot" }, el("button", { type: "button", class: "jr-btn", id: "jr-dt-edit", onclick: () => E.edit(entry.id) }, JR.icon("edit"), "Редагувати"),
        !media.length && mediaFields().length ? el("button", { type: "button", class: "jr-btn is-quiet", id: "jr-dt-shot", onclick: () => E.edit(entry.id) }, JR.icon("image"), "Додати скріншот") : null)));
  }

  /** Смуга угоди: стоп, вхід і тейк у масштабі та місце виходу. Нічого не показує, якщо цін бракує або вони суперечать напрямку. */
  function ladder(d, live) {
    const n = (k) => { const v = parseFloat(String(d[k] ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(v) ? v : null; };
    const en = n("entry"), st = n("stop"), tp = n("take"), ex = live ? null : n("exit");
    if (en == null || st == null || en === st) return null;
    const up = en > st ? 1 : -1, risk = Math.abs(en - st), R = (v) => ((v - en) * up) / risk;
    if (tp != null && R(tp) <= 0) return live ? el("p", { class: "jr-note is-bad", text: "Тейк і стоп мають бути по різні боки від входу." }) : null;
    // далекий тейк обрізаємо на 7R, щоб стоп і вхід не злипались; у підписі лишається справжнє співвідношення
    const hi = Math.min(7, Math.max(tp != null ? R(tp) : 0, ex != null ? R(ex) : 0, 0.5)), lo = Math.max(-4, Math.min(-1, ex != null ? R(ex) : -1)), pos = (r) => `${((Math.min(hi, Math.max(lo, r)) - lo) / (hi - lo)) * 100}%`;
    const mk = (cls, from, to) => { const x = el("i", { class: cls }); x.style.left = pos(from); x.style.width = `calc(${pos(to)} - ${pos(from)})`; return x; };
    const tick = (r, label, cls) => { const x = el("span", { class: cls || null, text: label }); x.style.left = pos(r); return x; };
    const bar = el("div", { class: "jr-lad-bar" }, mk("neg", -1, 0), tp != null ? mk("pos", 0, R(tp)) : null, ex != null ? (() => { const x = el("b", { title: "Вихід" }); x.style.left = pos(R(ex)); return x; })() : null);
    return el("div", { class: "jr-lad", role: "img", "aria-label": `Стоп ${fmt.num(st, 8)}, вхід ${fmt.num(en, 8)}${tp != null ? `, тейк ${fmt.num(tp, 8)}, співвідношення 1 до ${fmt.num(R(tp), 2)}` : ""}${ex != null ? `, вихід ${fmt.num(ex, 8)}` : ""}` },
      bar, el("div", { class: "jr-lad-t" }, tick(-1, "Стоп", "is-l"), tick(0, "Вхід"), tp != null ? tick(R(tp), `Тейк 1 : ${fmt.num(R(tp), 1)}`, "is-r") : null));
  }

  // ---------------------------------------------------------------- форма запису: три кроки
  const STEP = { opened_at: 0, symbol: 0, direction: 0, setup: 0, timeframe: 0, session: 0, emo_before: 0, entry: 1, stop: 1, take: 1, lot: 1, size: 1, leverage: 1, risk_pct: 1, rr: 1 };
  const STEP_NAMES = ["Що", "План", "Результат"];
  const stepOf = (f) => (f.type === "media" ? 0 : STEP[f.key] ?? 2);
  E.edit = async function (id) {
    const j = JR.currentJournal();
    let entry = null;
    if (id) {
      entry = loaded.find((e) => e.id === id);
      try { entry = (await JR.api.get(`/entries/${id}`)).entry; } catch (e) { JR.toast(e.message, "error"); return; }
    }
    const isNew = !entry;
    const data = entry ? entry.data : { opened_at: fmt.nowInput() };
    const inputs = [], groups = [[], [], []], optional = [[], [], []];
    for (const f of visibleFields().filter((x) => x.type !== "media")) {
      const inp = JR.fields.input(f, data[f.key], { market: j.market });
      inputs.push([f, inp]);
      (f.optional ? optional : groups)[stepOf(f)].push(inp.node);
    }
    const hints = { r: el("small", { class: "jr-rhint", "aria-live": "polite" }), rr: el("small", { class: "jr-rhint", "aria-live": "polite" }) };
    const lad = el("div", { id: "jr-lad", "aria-live": "polite" });
    const updateAuto = () => {
      const cur = Object.fromEntries(inputs.map(([f, i]) => [f.key, f.type === "text" || f.type === "number" || f.type === "select" ? i.get() : null]));
      for (const [key, calc, fmtv] of [["r", JR.fields.calcR, (v) => `${fmt.signed(v)} R`], ["rr", JR.fields.calcRR, (v) => `1:${fmt.num(v, 2)}`]]) {
        const field = inputs.find(([f]) => f.key === key);
        if (!field) continue;
        const auto = cur[key] == null ? calc(cur) : null;
        hints[key].textContent = auto != null ? `Порахується автоматично: ${fmtv(auto)}` : "";
        if (!hints[key].isConnected) field[1].node.append(hints[key]);
      }
      lad.replaceChildren(ladder(cur, true) || "");
    };
    for (const [f, i] of inputs) if (i.input && ["entry", "stop", "take", "exit", "r", "rr", "direction"].includes(f.key)) { i.input.addEventListener("input", updateAuto); i.input.addEventListener("change", updateAuto); }

    // сетапи, які вже траплялись у журналі, пропонуються при введенні
    let setups = [];
    try { setups = (await JR.api.get(`/journals/${j.id}/setups`)).setups; } catch (e) { /* підказки не критичні */ }

    // файли
    const pending = [];                                              // { file, field, url, node }
    let touched = false;                                               // видалили збережений файл, але форму закрили без збереження
    const mediaBoxes = mediaFields().map((f, i) => mediaSection(f, entry, pending, i === 0, { onChange: () => { touched = true; } }));

    // кроки: показуємо лише ті, у яких є поля
    let at = 0;
    const steps = STEP_NAMES.map((name, i) => ({ name, i })).filter(({ i }) => groups[i].length || optional[i].length || (i === 0 && mediaBoxes.length));
    const filled = (i) => inputs.some(([f, x]) => f.optional && stepOf(f) === i && x.get() != null);
    const sections = steps.map(({ i }) => el("section", { class: "jr-step", "data-step": String(i), id: `jr-step-p${i}`, role: "tabpanel", "aria-labelledby": `jr-step-${i}` },
      el("div", { class: "jr-grid" }, groups[i]), i === 1 ? lad : null,
      optional[i].length ? el("details", { class: "jr-opt-f", open: filled(i) ? true : null }, el("summary", { text: "Ще поля" }), el("div", { class: "jr-grid" }, optional[i])) : null,
      i === 0 ? mediaBoxes : null));
    const tabs = steps.map(({ name, i }, n) => el("button", { type: "button", role: "tab", class: "jr-step-t", id: `jr-step-${i}`, "aria-controls": `jr-step-p${i}`, text: name, onclick: () => go(n) }));

    const err = el("div", { class: "jr-error", role: "alert", hidden: true });
    const saveText = isNew ? "Зберегти запис" : "Зберегти";
    const save = el("button", { type: "submit", class: "jr-btn is-primary", id: "jr-save", text: saveText });
    const next = el("button", { type: "button", class: "jr-btn is-primary", id: "jr-next", text: "Далі", onclick: () => go(at + 1) });
    const prev = el("button", { type: "button", class: "jr-btn", id: "jr-prev", text: "Назад", onclick: () => go(at - 1) });
    const del = entry ? el("button", { type: "button", class: "jr-btn is-danger-quiet", text: "Видалити запис", onclick: async () => {
      const ok = await JR.confirm({ title: "Видалити запис?", text: "Запис і всі його файли буде видалено без можливості відновлення.", ok: "Видалити", danger: true });
      if (!ok) return;
      try { await JR.api.del(`/entries/${entry.id}`); forceClose(); if (E.current === entry.id) E.close(); JR.toast("Запис видалено"); changed(); } catch (e) { JR.showError(err, e); }
    } }) : null;
    const body = el("div", { class: "jr-sheet-b" }, sections, err);
    const form = el("form", { class: "jr-entry-form jr-sheet", novalidate: "novalidate", "aria-label": entry ? "Редагування запису" : "Новий запис" },
      el("div", { class: "jr-dlg-head" },
        el("h2", { id: "jr-dlg-title", tabindex: "-1", text: entry ? "Редагування запису" : "Новий запис" }),
        JR.iconBtn("x", "Закрити", () => close(), { class: "jr-ib jr-x" })),
      steps.length > 1 ? el("div", { class: "jr-steps-t", role: "tablist", "aria-label": "Кроки запису" }, tabs) : null,
      body,
      el("div", { class: "jr-actions jr-sheet-f" }, del, prev, el("span", { class: "jr-spacer" }), save, next));
    function go(n) {
      const back = n < at;
      at = Math.max(0, Math.min(steps.length - 1, n));
      sections.forEach((s, k) => { s.hidden = k !== at; s.classList.toggle("is-back", back); });
      tabs.forEach((t, k) => { t.setAttribute("aria-selected", String(k === at)); t.classList.toggle("is-done", isNew && k < at); });
      const last = at === steps.length - 1;
      next.hidden = !isNew || last; prev.hidden = !isNew || !at;
      save.classList.toggle("is-primary", !isNew || last); save.textContent = isNew && !last ? "Зберегти" : saveText;
      body.scrollTop = 0;
    }
    const goField = (key) => { const f = inputs.find(([x]) => x.key === key); if (!f) return; const n = steps.findIndex((s) => s.i === stepOf(f[0])); if (n >= 0 && n !== at) go(n); const x = $("#jr-f-" + key); if (x) { const dt = x.closest("details"); if (dt) dt.open = true; x.focus(); } };
    go(0);
    let closeFn = () => {};
    const close = () => closeFn();
    updateAuto();

    // відповіді на приховані з форми поля (типово це питання розбору місяця) лишаються в записі: форма їх не показує, але й не стирає
    const kept = Object.fromEntries(state.fields.filter((f) => f.hidden && f.type !== "media" && data[f.key] != null).map((f) => [f.key, data[f.key]]));
    const readPayload = () => { const out = { ...kept }; for (const [f, i] of inputs) { const v = i.get(); if (v != null) out[f.key] = v; } return out; };
    const snapshot = JSON.stringify(readPayload());
    const dirty = () => JSON.stringify(readPayload()) !== snapshot || pending.length > 0;
    let saving = false;
    // Enter у полі нового запису веде на наступний крок, а не зберігає напівпорожній запис
    form.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && isNew && at < steps.length - 1 && ev.target.tagName === "INPUT" && ev.target.type !== "checkbox") { ev.preventDefault(); go(at + 1); } });

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (save.disabled) return;
      err.hidden = true;
      const payload = readPayload();
      if (!payload.opened_at) { goField("opened_at"); JR.showError(err, new Error("Вкажи дату й час входу.")); return; }
      save.disabled = true; save.textContent = "Зберігаю…"; saving = true;
      const restore = () => { save.disabled = false; save.textContent = saveText; saving = false; };
      let saved;
      try {
        saved = (entry ? await JR.api.put(`/entries/${entry.id}`, { data: payload }) : await JR.api.post(`/journals/${j.id}/entries`, { data: payload })).entry;
      } catch (e) {
        restore();
        if (e.field) goField(e.field);
        JR.showError(err, e); err.scrollIntoView({ block: "nearest" });
        return;
      }
      const failed = [];
      for (const p of pending.slice()) {
        p.setStatus("Завантажую…");
        try {
          await JR.api.upload(`/entries/${saved.id}/media?field=${encodeURIComponent(p.field)}&name=${encodeURIComponent(p.file.name)}`, p.file);
          pending.splice(pending.indexOf(p), 1);
          p.setStatus("Готово");
        } catch (e) { failed.push(`${p.file.name}: ${e.message}`); p.setStatus("Помилка", true); }
      }
      if (failed.length) {
        // запис збережено, але частина файлів не пройшла: лишаємо форму відкритою в режимі редагування
        entry = saved; restore(); go(0);
        JR.showError(err, new Error("Запис збережено, але не все завантажилось. " + failed.join(" ")));
        changed();
        return;
      }
      saving = false; touched = false; fresh = isNew ? saved.id : null; forceClose(); JR.toast(isNew ? "Запис збережено" : "Збережено"); changed();
    });
    let doneFn = () => {};
    const forceClose = () => { pending.forEach((p) => URL.revokeObjectURL(p.url)); doneFn(null); };
    // Закриття (×, Esc, «Назад» на телефоні) не губить незбережене мовчки
    const askClose = async () => {
      if (saving) return;
      if (dirty()) {
        const ok = await JR.confirm({ title: "Закрити без збереження?", text: "У формі є незбережені зміни. Вони зникнуть.", ok: "Закрити без збереження", danger: true });
        if (!ok) return;
      }
      forceClose();
    };
    closeFn = askClose;
    const focusOn = !JR.coarse() && inputs.find(([f]) => f.key === "symbol");
    if (isNew && focusOn && focusOn[1].input) focusOn[1].input.setAttribute("data-autofocus", "1"); else form.querySelector("h2").setAttribute("data-autofocus", "1");
    await JR.modal((done) => {
      doneFn = done;
      form.append(el("datalist", { id: "jr-setups" }, setups.map((x) => el("option", { value: x.name }))), el("datalist", { id: "jr-symbols" }, symbolsOf(j).map((s) => el("option", { value: s }))));
      return form;
    }, { cls: "is-sheet", onEscape: askClose });
    if (touched) changed();
  };
  /** Підказки інструментів: спершу ті, що вже є в журналі, далі поширені для ринку. */
  const symbolsOf = (j) => [...new Set([...loaded.map((e) => e.data.symbol).filter(Boolean), ...JR.fields.symbols(j && j.market)])].slice(0, 40);

  // ---------------------------------------------------------------- файли в формі
  /* opts: { imagesOnly: лише фото (скріншоти), onChange: викликається після видалення файла }.
     Використовується також у формі угоди бектесту (js/jr-backtest.js), тому entry тут це будь-що з масивом media. */
  function mediaSection(field, entry, pending, first, opts = {}) {
    const existing = entry ? entry.media.filter((m) => m.field === field.key) : [];
    const grid = el("div", { class: "jr-thumbs" });
    const limits = state.meta.limits;
    const err = el("p", { class: "jr-note jr-warn", hidden: true });
    let seq = 0;
    // Усе, що можна гортати в перегляді: збережені файли поля і ті, що додані до запису, але ще не збережені
    const viewItems = () => [
      ...(entry ? entry.media.filter((x) => x.field === field.key) : []),
      ...pending.filter((p) => p.field === field.key).map((p) => ({ id: p.vid, name: p.file.name, mime: p.type, url: p.url, size: p.file.size, note: "ще не збережено" }))];
    const paintThumb = (m) => {
      const node = thumb(m, viewItems, {
        onDelete: async () => {
          const ok = await JR.confirm({ title: "Видалити файл?", text: m.name, ok: "Видалити", danger: true });
          if (!ok) return;
          try { await JR.api.del(`/media/${m.id}`); node.remove(); if (entry) entry.media = entry.media.filter((x) => x.id !== m.id); JR.refreshCounts(); if (opts.onChange) opts.onChange(); } catch (e) { JR.toast(e.message, "error"); }
        } });
      grid.append(node);
    };
    existing.forEach(paintThumb);
    const addFiles = (files) => {
      err.hidden = true;
      const bad = [];
      for (const file of files) {
        const ext = (file.name.split(".").pop() || "").toLowerCase();
        const type = file.type || ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" }[ext] || "");
        const isVideo = type.startsWith("video/"), isImage = type.startsWith("image/") && type !== "image/svg+xml";
        if (opts.imagesOnly && isVideo) { bad.push(`${file.name}: тут можна додавати лише фото`); continue; }
        if (!isVideo && !isImage) { bad.push(`${file.name}: підтримуються ${opts.imagesOnly ? "фото" : "фото й відео"}`); continue; }
        const lim = (isVideo ? limits.video_mb : limits.image_mb) * 1048576;
        if (file.size > lim) { bad.push(`${file.name}: більше ${isVideo ? limits.video_mb : limits.image_mb} МБ`); continue; }
        if (existing.length + pending.length >= limits.media_per_entry) { bad.push(`не більше ${limits.media_per_entry} файлів до запису`); break; }
        const url = URL.createObjectURL(file);
        const status = el("span", { class: "jr-thumb-status", text: "Буде завантажено" });
        const vid = "pending-" + (++seq);
        const view = el("button", { type: "button", class: "jr-thumb-open", "aria-label": `Відкрити ${file.name}`, onclick: () => E.lightbox(viewItems(), vid) },
          isVideo ? el("video", { src: url, muted: true, preload: "metadata", "aria-hidden": "true" }) : el("img", { src: url, alt: file.name }),
          isVideo ? el("span", { class: "jr-play", "aria-hidden": "true", text: "▶" }) : null);
        const node = el("figure", { class: "jr-thumb is-pending" }, view,
          el("figcaption", null, el("span", { class: "jr-thumb-name", text: file.name }), status),
          el("button", { type: "button", class: "jr-thumb-x", "aria-label": `Прибрати ${file.name}`, text: "×", onclick: () => { pending.splice(pending.indexOf(item), 1); URL.revokeObjectURL(url); node.remove(); } }));
        const item = { file, field: field.key, url, node, vid, type, setStatus: (t, bad2) => { status.textContent = t; status.classList.toggle("is-bad", !!bad2); } };
        pending.push(item); grid.append(node);
      }
      if (bad.length) { err.textContent = bad.join("; ") + "."; err.hidden = false; }
    };
    const input = el("input", { type: "file", accept: opts.imagesOnly ? "image/png,image/jpeg,image/webp,image/gif" : "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime", multiple: true, class: "jr-file", id: "jr-file-" + field.key });
    input.addEventListener("change", () => { addFiles([...input.files]); input.value = ""; });
    const drop = el("label", { class: "jr-drop", for: input.id },
      el("strong", { text: opts.imagesOnly ? "Додати скріншоти" : "Додати фото або відео" }),
      el("span", { text: `Перетягни сюди, натисни або встав зі скріншота (Ctrl+V чи кнопка «Вставити»). ${opts.imagesOnly ? `Фото до ${limits.image_mb} МБ.` : `Фото до ${limits.image_mb} МБ, відео до ${limits.video_mb} МБ.`}` }));
    ["dragenter", "dragover"].forEach((n) => drop.addEventListener(n, (ev) => { ev.preventDefault(); drop.classList.add("is-over"); }));
    ["dragleave", "drop"].forEach((n) => drop.addEventListener(n, (ev) => { ev.preventDefault(); drop.classList.remove("is-over"); }));
    drop.addEventListener("drop", (ev) => addFiles([...ev.dataTransfer.files]));
    // Кнопка «Вставити»: бере зображення з буфера обміну (скріншот, скопійоване фото) без Ctrl+V
    const warn = (t) => { err.textContent = t; err.hidden = false; };
    const paste = el("button", { type: "button", class: "jr-btn jr-paste", id: "jr-paste-" + field.key, title: "Вставити фото чи скріншот з буфера обміну",
      onclick: async () => {
        err.hidden = true;
        if (!navigator.clipboard || !navigator.clipboard.read) { warn("Цей браузер не дозволяє читати буфер обміну кнопкою. Натисни Ctrl+V (на Mac ⌘V), коли відкрито цю форму."); return; }
        try {
          const found = [];
          for (const it of await navigator.clipboard.read()) {
            const type = it.types.find((t) => t.startsWith("image/") && t !== "image/svg+xml");
            if (!type) continue;
            const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" }[type];
            if (!ext) continue;
            const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
            const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
            found.push(new File([await it.getType(type)], `pasted-${stamp}${found.length ? "-" + (found.length + 1) : ""}.${ext}`, { type }));
          }
          if (!found.length) { warn("У буфері обміну немає зображення. Скопіюй скріншот чи фото і натисни «Вставити» ще раз."); return; }
          addFiles(found);
        } catch (e) {
          warn(e && e.name === "NotAllowedError" ? "Браузер не дав доступ до буфера обміну. Дозволь його в налаштуваннях сайту або натисни Ctrl+V." : "Не вдалося вставити з буфера обміну. Спробуй Ctrl+V.");
        }
      } }, JR.icon("paste"), el("span", { text: "Вставити" }));
    const section = el("section", { class: "jr-media", "aria-label": field.label }, el("h3", { text: field.label }), el("div", { class: "jr-media-row" }, drop, paste), input, err, grid);
    // Вставка з буфера: скріншот або скопійований у провіднику файл. Працює, навіть якщо курсор у текстовому полі,
    // бо файл у таке поле вставити неможливо. Звичайний текст вставляється як завжди. Вставку приймає лише перше файлове поле.
    if (first) {
      const dlgPaste = (ev) => {
        if (!section.isConnected) { document.removeEventListener("paste", dlgPaste); return; }
        if (document.querySelector(".jr-dialog.is-lightbox")) return;
        const files = pastedFiles(ev.clipboardData);
        if (!files.length) return;
        ev.preventDefault();
        addFiles(files);
      };
      document.addEventListener("paste", dlgPaste);
    }
    return section;
  }

  E.mediaSection = mediaSection;

  function pastedFiles(cd) {
    if (!cd) return [];
    const out = [...(cd.files || [])];
    if (!out.length) for (const it of cd.items || []) if (it.kind === "file") { const f = it.getAsFile(); if (f) out.push(f); }
    return out;
  }

  function thumb(m, siblings, hooks) {
    const url = m.url;
    const isVideo = m.mime.startsWith("video/");
    const open = el("button", { type: "button", class: "jr-thumb-open", "aria-label": `Відкрити ${m.name}`, onclick: () => E.lightbox(typeof siblings === "function" ? siblings() : siblings, m.id) },
      isVideo ? el("video", { src: url + "#t=0.1", preload: "metadata", muted: true, "aria-hidden": "true" }) : el("img", { src: url, alt: m.name, loading: "lazy" }),
      isVideo ? el("span", { class: "jr-play", "aria-hidden": "true", text: "▶" }) : null);
    return el("figure", { class: "jr-thumb" }, open,
      el("figcaption", null, el("span", { class: "jr-thumb-name", text: m.name }), el("span", { class: "jr-thumb-status", text: fmt.bytes(m.size) })),
      hooks && hooks.onDelete ? el("button", { type: "button", class: "jr-thumb-x", "aria-label": `Видалити ${m.name}`, text: "×", onclick: hooks.onDelete }) : null);
  }

  // ---------------------------------------------------------------- перегляд на весь екран
  // Фото розкривається на все вікно: коліщатко або кнопки +/− змінюють масштаб, перетягування пересуває, подвійний клік
  // наближає, «1:1» показує справжні пікселі скріншота. Працює і для ще незбережених файлів (адреса blob:).
  E.lightbox = function (items, startId) {
    let idx = Math.max(0, items.findIndex((m) => m.id === startId));
    return JR.modal((done, dlg) => {
      let s = 1, tx = 0, ty = 0, node = null, pinch = null, moved = 0, downTarget = null, startX = 0, startY = 0;
      const ptrs = new Map();
      const stage = el("div", { class: "jr-vw-stage", tabindex: "-1", "data-autofocus": "1" });
      const title = el("span", { class: "jr-vw-name" });
      const note = el("span", { class: "jr-vw-note" });
      const count = el("span", { class: "jr-vw-count" });
      const level = el("span", { class: "jr-vw-level", "aria-live": "polite" });
      const isImg = () => !!node && node.tagName === "IMG";
      const fitK = () => (node && node.naturalWidth ? node.clientWidth / node.naturalWidth : 1);
      const maxS = () => Math.min(24, Math.max(6, 4 / (fitK() || 1)));
      const clamp = () => {
        const mx = Math.max(0, (node.clientWidth * s - stage.clientWidth) / 2), my = Math.max(0, (node.clientHeight * s - stage.clientHeight) / 2);
        tx = Math.min(mx, Math.max(-mx, tx)); ty = Math.min(my, Math.max(-my, ty));
      };
      const apply = () => {
        if (!isImg()) { level.textContent = ""; return; }
        if (s <= 1.001) { s = 1; tx = 0; ty = 0; }
        clamp();
        node.style.transform = s === 1 ? "" : `translate(${tx}px, ${ty}px) scale(${s})`;
        stage.classList.toggle("is-zoomed", s > 1);
        level.textContent = node.naturalWidth ? `${Math.round(fitK() * s * 100)}%` : "";
      };
      // Масштабування навколо точки (px, py — від центру області перегляду)
      const zoomTo = (ns, px = 0, py = 0) => {
        if (!isImg()) return;
        ns = Math.min(maxS(), Math.max(1, ns));
        const k = ns / s;
        tx = px - (px - tx) * k; ty = py - (py - ty) * k; s = ns;
        apply();
      };
      const rel = (cx, cy) => { const r = stage.getBoundingClientRect(); return [cx - r.left - r.width / 2, cy - r.top - r.height / 2]; };
      const actual = () => { const k = fitK(); return k > 0 && k < 1 ? 1 / k : 1; };
      const toggleActual = () => { if (Math.abs(s - actual()) < 0.02 || actual() === 1) zoomTo(1); else zoomTo(actual()); };

      const zoomBtns = [];
      const tool = (cls, text, label, fn) => {
        const b = el("button", { type: "button", class: "jr-vw-btn " + cls, title: label, "aria-label": label, text, onclick: fn });
        zoomBtns.push(b);
        return b;
      };
      const open = el("a", { class: "jr-vw-btn", title: "Відкрити в новій вкладці", "aria-label": "Відкрити в новій вкладці", target: "_blank", rel: "noopener", text: "↗" });
      const fs = dlg.requestFullscreen ? el("button", { type: "button", class: "jr-vw-btn", id: "jr-vw-fs", title: "Повноекранний режим (F)", "aria-label": "Повноекранний режим", text: "⛶",
        onclick: () => { try { (document.fullscreenElement ? document.exitFullscreen() : dlg.requestFullscreen()).catch(() => {}); } catch (e) { /* не підтримується */ } } }) : null;
      const prev = el("button", { type: "button", class: "jr-vw-nav is-prev", id: "jr-vw-prev", "aria-label": "Попереднє", text: "‹", onclick: () => step(-1) });
      const next = el("button", { type: "button", class: "jr-vw-nav is-next", id: "jr-vw-next", "aria-label": "Наступне", text: "›", onclick: () => step(1) });

      const show = () => {
        const m = items[idx], isV = m.mime.startsWith("video/");
        s = 1; tx = 0; ty = 0; ptrs.clear(); pinch = null;
        node = isV ? el("video", { src: m.url, controls: true, autoplay: true, playsinline: true }) : el("img", { src: m.url, alt: m.name, draggable: false });
        if (!isV) node.addEventListener("load", apply);
        stage.classList.remove("is-zoomed", "is-drag");
        stage.classList.toggle("is-video", isV);
        stage.replaceChildren(node);
        zoomBtns.forEach((b) => { b.disabled = isV; });
        title.textContent = m.name; note.textContent = m.note || ""; note.hidden = !m.note;
        count.textContent = items.length > 1 ? `${idx + 1} / ${items.length}` : "";
        open.href = m.url;
        apply();
      };
      const step = (d) => { if (items.length > 1) { idx = (idx + d + items.length) % items.length; show(); } };

      // Масштаб: коліщатко (і щипок на тачпаді)
      stage.addEventListener("wheel", (ev) => {
        if (!isImg()) return;
        ev.preventDefault();
        const dy = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY;
        const [px, py] = rel(ev.clientX, ev.clientY);
        zoomTo(s * Math.exp(-dy * (ev.ctrlKey ? 0.01 : 0.0015)), px, py);
      }, { passive: false });
      stage.addEventListener("dblclick", (ev) => {
        if (!isImg()) return;
        const [px, py] = rel(ev.clientX, ev.clientY);
        if (s > 1.01) zoomTo(1); else zoomTo(Math.max(2.5, actual()), px, py);
      });
      // Пересування мишею/пальцем і щипок двома пальцями; свайп вбік гортає, клік по порожньому полю закриває
      stage.addEventListener("pointerdown", (ev) => {
        if (!isImg() || ev.button > 0) return;
        downTarget = ev.target;
        try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* ігноруємо */ }
        ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (ptrs.size === 1) { moved = 0; startX = ev.clientX; startY = ev.clientY; }
        if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s }; }
        if (s > 1) stage.classList.add("is-drag");
      });
      stage.addEventListener("pointermove", (ev) => {
        const p = ptrs.get(ev.pointerId);
        if (!p) return;
        const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
        p.x = ev.clientX; p.y = ev.clientY; moved += Math.abs(dx) + Math.abs(dy);
        if (ptrs.size === 2 && pinch) {
          const [a, b] = [...ptrs.values()];
          const [px, py] = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
          zoomTo(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, px, py);
        } else if (ptrs.size === 1 && s > 1) { tx += dx; ty += dy; apply(); }
      });
      const release = (ev) => {
        if (!ptrs.has(ev.pointerId)) return;
        ptrs.delete(ev.pointerId);
        if (ptrs.size < 2) pinch = null;
        if (ptrs.size) return;
        stage.classList.remove("is-drag");
        if (ev.type !== "pointerup") return;
        if (moved < 6) { if (downTarget === stage && s === 1) done(null); }
        else if (ev.pointerType !== "mouse" && s === 1 && Math.abs(ev.clientX - startX) > 60 && Math.abs(ev.clientY - startY) < 60) step(ev.clientX < startX ? 1 : -1);
      };
      stage.addEventListener("pointerup", release);
      stage.addEventListener("pointercancel", release);

      dlg.addEventListener("keydown", (ev) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.key === "ArrowLeft") { ev.preventDefault(); step(-1); }
        else if (ev.key === "ArrowRight") { ev.preventDefault(); step(1); }
        else if (ev.key === "+" || ev.key === "=") zoomTo(s * 1.5);
        else if (ev.key === "-" || ev.key === "_") zoomTo(s / 1.5);
        else if (ev.key === "0") zoomTo(1);
        else if (ev.key === "1") toggleActual();
        else if (ev.code === "KeyF" && fs) fs.click();
      });
      const onResize = () => { if (!dlg.isConnected) { window.removeEventListener("resize", onResize); return; } apply(); };
      window.addEventListener("resize", onResize);

      const bar = el("div", { class: "jr-vw-bar" },
        el("h2", { id: "jr-dlg-title", class: "jr-vw-h" }, title, note, count),
        el("div", { class: "jr-vw-tools" },
          tool("", "−", "Зменшити (−)", () => zoomTo(s / 1.5)), level, tool("", "+", "Збільшити (+)", () => zoomTo(s * 1.5)),
          tool("is-text", "По екрану", "Вмістити в екран (0)", () => zoomTo(1)),
          tool("is-text", "1:1", "Справжній розмір, один піксель до одного (1)", toggleActual),
          fs, open),
        el("button", { type: "button", class: "jr-vw-btn is-close", id: "jr-vw-close", title: "Закрити (Esc)", "aria-label": "Закрити", text: "×", onclick: () => done(null) }));
      show();
      return el("div", { class: "jr-vw" }, bar, el("div", { class: "jr-vw-main" }, stage, items.length > 1 ? prev : null, items.length > 1 ? next : null));
    }, { cls: "is-lightbox" });
  };

  E.resetFilters = () => { filters = { ...NONE }; loaded = []; total = 0; months = []; more = false; };
})();
