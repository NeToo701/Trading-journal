/* Журнал: статистика. Крива результату, підсумки, «що дає результат» (сетап, інструмент, день тижня, емоції, помилки), календар днів
   і результат за днями, тижнями, місяцями, кварталами чи роками.
   Усе рахує lib/jl-stats.js із записів журналу; тут лише показ. Увесь текст вставляється через textContent. */
(function () {
  "use strict";
  const JR = window.JR;
  const { el, fmt } = JR;
  const $ = (s, r) => (r || document).querySelector(s);

  const S = (JR.stats = {});
  const GROUPS = [["day", "Дні"], ["week", "Тижні"], ["month", "Місяці"], ["quarter", "Квартали"], ["year", "Роки"]];
  const RANGES = [["all", "Усе"], ["30", "30 днів"], ["90", "90 днів"], ["year", "Цей рік"], ["custom", "Свій період"]];
  const DIMS = [["setup", "Сетап"], ["symbol", "Інструмент"], ["direction", "Напрямок"], ["weekday", "День"], ["emo_before", "Емоція до"], ["emo_after", "Емоція після"], ["mistake", "Помилка"], ["rules", "За правилами"]];
  const MONTH_NAMES = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
  const MONTHS_G = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
  const WEEK_SHORT = ["пн", "вт", "ср", "чт", "пт", "сб", "нд"];
  const prefs = { group: "month", unit: "r", own: false, range: "all", from: "", to: "", dim: "setup" };
  let calMonth = null;                     // { y, m } для календаря днів
  let seq = 0, data = null;

  const unitLabel = (j) => (prefs.unit === "r" ? "R" : prefs.unit === "pct" ? "%" : j.currency);
  const val = (row) => (prefs.unit === "r" ? row.r : prefs.unit === "pct" ? row.pct : row.pnl);
  const of = (s, r, pct, pnl) => (prefs.unit === "r" ? s[r] : prefs.unit === "pct" ? s[pct] : s[pnl]);
  const show = (x, d = 2) => (x == null ? "—" : fmt.signed(x, d));
  const plain = (x, d = 2) => (x == null ? "—" : fmt.num(x, d));
  const withUnit = (x, d) => (x == null ? "—" : `${show(x, d)} ${unitLabel(JR.currentJournal())}`);
  const trades = (n) => JR.plural(n, "угода", "угоди", "угод");
  const wrText = (r) => (r.win_rate == null ? "" : `, winrate ${plain(r.win_rate, 0)}%`);

  // ---------------------------------------------------------------- каркас
  function applyRange() {
    const now = new Date(), pad = (n) => String(n).padStart(2, "0"), iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (prefs.range === "custom") return;
    if (prefs.range === "all") { prefs.from = ""; prefs.to = ""; return; }
    prefs.to = iso(now);
    if (prefs.range === "year") prefs.from = `${now.getFullYear()}-01-01`;
    else { const d = new Date(now); d.setDate(d.getDate() - Number(prefs.range) + 1); prefs.from = iso(d); }
  }
  S.render = function (root) {
    const j = JR.currentJournal();
    const from = el("input", { type: "date", "aria-label": "Від", id: "jr-st-from", value: prefs.from }), to = el("input", { type: "date", "aria-label": "До", id: "jr-st-to", value: prefs.to });
    const apply = () => { prefs.from = from.value; prefs.to = to.value; load(); };
    from.addEventListener("change", apply); to.addEventListener("change", apply);
    const dates = el("div", { class: "jr-filters", id: "jr-st-dates", hidden: prefs.range !== "custom" }, el("label", { class: "jr-range" }, el("span", { text: "Від" }), from), el("label", { class: "jr-range" }, el("span", { text: "До" }), to));
    const range = JR.seg("jr-st-range", "Період", RANGES, prefs.range, (v) => { prefs.range = v; applyRange(); dates.hidden = v !== "custom"; from.value = prefs.from; to.value = prefs.to; load(); });
    const unit = JR.seg("jr-st-unit", "Одиниці", [["r", "R"], ["pct", "%"], ["pnl", j.currency]], prefs.unit, (v) => { prefs.unit = v; prefs.own = true; paint(); }, { id: "jr-st-units" });
    applyRange();
    root.replaceChildren(
      el("div", { class: "jr-toolbar jr-stat-bar" }, el("div", { class: "jr-segbox" }, range), unit, JR.winrateToggle(load)), dates,
      el("div", { class: "jr-error", id: "jr-stat-error", role: "alert", hidden: true }),
      el("div", { id: "jr-stat-body", "aria-live": "polite" }, el("p", { class: "jr-dim", text: "Рахую…" })));
    load();
  };

  async function load() {
    const my = ++seq;
    const j = JR.currentJournal();
    const qs = new URLSearchParams({ group: prefs.group });
    if (prefs.from) qs.set("from", prefs.from);
    if (prefs.to) qs.set("to", prefs.to);
    try {
      const d = await JR.api.get(`/journals/${j.id}/stats?${qs}`);
      if (my !== seq) return;
      data = d; $("#jr-stat-error").hidden = true;
      // поки одиниці не вибрано вручну, показуємо ті, у яких є дані: R, потім гроші, потім відсотки
      if (!prefs.own && d.summary.trades) {
        prefs.unit = d.summary.r != null ? "r" : d.summary.pnl != null ? "pnl" : d.summary.pct != null ? "pct" : "r";
        const box = $("#jr-st-units"); box.querySelector(`input[value="${prefs.unit}"]`).checked = true; box.dispatchEvent(new Event("change", { bubbles: true }));
      }
      paint();
    } catch (e) { if (my === seq && $("#jr-stat-error")) JR.showError($("#jr-stat-error"), e); }
  }

  // ---------------------------------------------------------------- малювання
  function paint() {
    const host = $("#jr-stat-body");
    if (!host || !data) return;
    const j = JR.currentJournal(), s = data.summary;
    if (!s.trades) {
      host.replaceChildren(el("div", { class: "jr-empty" },
        el("h3", { text: "Поки немає закритих угод для статистики" }),
        el("p", { text: s.open_trades ? `Відкритих записів: ${s.open_trades}. Вони не рахуються, поки не стануть закритими.` : prefs.from || prefs.to ? "За цей період угод немає. Обери інший або «Усе»." : "Додай записи з результатом: прибутком чи збитком, або з ціною входу, стопом і виходом, тоді R порахується сам." }),
        data.undated ? el("p", { class: "jr-note", text: `Записів без дати: ${data.undated}.` }) : null));
      return;
    }
    const pts = data.equity.map((p) => ({ v: val(p), tip: `Угода ${p.n}, ${fmt.dateTime(p.day)}: ${withUnit(val(p))}` }));
    const lead = insight(j);
    host.replaceChildren(
      ...(lead ? [el("p", { class: "jr-lead", id: "jr-insight", text: lead })] : []),
      el("section", { class: "jr-block is-first", "aria-label": "Крива результату" }, JR.chart(pts, { left: fmt.dateTime(data.equity[0].day), right: fmt.dateTime(data.equity[data.equity.length - 1].day), label: `Крива результату, ${trades(pts.length)}, підсумок ${withUnit(pts[pts.length - 1].v)}` })),
      kpis(s, j),
      el("div", { class: "jr-two" },
        el("section", { class: "jr-block", id: "jr-why" }, el("h2", { text: "Що дає результат" }), why()),
        el("section", { class: "jr-block", id: "jr-days" }, calendar(j))),
      el("section", { class: "jr-block", id: "jr-periods" }, el("div", { class: "jr-block-h" }, el("h2", { text: "За періодами" }),
        el("div", { class: "jr-segbox" }, JR.seg("jr-st-group", "Групування", GROUPS, prefs.group, (v) => { prefs.group = v; load(); }))),
        JR.bars(data.periods.slice().reverse().map((r) => ({ name: r.label, sub: `${trades(r.trades)}${wrText(r)}${r.win_rate == null ? "" : ` (${r.wins} з ${r.wr_base})`}`, value: val(r), text: withUnit(val(r)) })), { id: "jr-period-bars" })),
      el("p", { class: "jr-note", text: `${data.undated ? `Записів без дати, які не рахуються: ${data.undated}. ` : ""}Дата угоди в статистиці це дата виходу, а якщо її немає, дата входу.` }));
  }

  /** Одне речення замість таблиці: який сетап тягне результат угору, а який униз. Лише за достатньою кількістю угод. */
  function insight(j) {
    const inR = data.summary.r != null, avg = (r) => (inR ? r.avg_r : r.avg_pnl), u = inR ? "R" : j.currency;
    const rows = (data.by_setup || []).filter((r) => r.trades >= 3 && avg(r) != null).sort((a, b) => avg(b) - avg(a));
    if (rows.length < 2 || avg(rows[0]) <= 0) return "";
    const a = rows[0], z = rows[rows.length - 1], sum = inR ? z.r : z.pnl;
    return `Найкраще працює «${a.name}»: ${show(avg(a))} ${u} на угоду за ${trades(a.trades)}.${sum < 0 ? ` «${z.name}» у мінусі: ${show(sum)} ${u}.` : ""}`;
  }

  function kpis(s, j) {
    const u = unitLabel(j), total = of(s, "r", "pct", "pnl"), avg = of(s, "avg_r", "avg_pct", "avg_pnl"), dd = of(s, "max_drawdown_r", "max_drawdown_pct", "max_drawdown");
    const best = of(s, "best_r", "best_pct", "best"), worst = of(s, "worst_r", "worst_pct", "worst");
    return el("div", { class: "jr-kpis" },
      JR.kpi("Результат", withUnit(total), trades(s.trades), fmt.sign(total)),
      JR.kpi("Winrate", s.win_rate == null ? "—" : `${plain(s.win_rate, 1)}%`, `${s.wins} з ${s.wr_base}${s.wr_base === s.trades ? "" : " без беззбиткових"}; збиткових ${s.losses}, беззбиток ${s.be}`),
      JR.kpi("Профіт-фактор", s.profit_factor == null ? "—" : plain(s.profit_factor), "сума виграшів ÷ сума збитків"),
      JR.kpi("Середня угода", withUnit(avg), null, fmt.sign(avg)),
      JR.kpi("Виграш ÷ збиток", s.payoff == null ? "—" : plain(s.payoff), "середній виграш до середнього збитку"),
      JR.kpi("Макс. просадка", dd ? `−${plain(dd)} ${u}` : dd == null ? "—" : `0 ${u}`, "від піку кривої", dd ? "neg" : ""),
      JR.kpi("Найкраща і найгірша", best == null ? "—" : `${show(best)} / ${show(worst)}`, `одна угода, ${u}`),
      JR.kpi("Серії поспіль", `${s.win_streak} / ${s.loss_streak}`, "прибуткових / збиткових"),
      s.avg_discipline != null ? JR.kpi("Дотримання плану", `${plain(s.avg_discipline, 1)} з 5`, "середня оцінка") : null,
      s.open_trades ? JR.kpi("Відкриті", String(s.open_trades), "ще не рахуються") : null);
  }

  // ---- що дає результат: одна розбивка з перемикачем замість восьми таблиць
  function why() {
    const dims = DIMS.filter(([k]) => (data["by_" + k] || []).length);
    if (!dims.length) return el("p", { class: "jr-dim", text: "Заповнюй у записах сетап, емоції й помилки, і тут буде видно, що приносить гроші, а що забирає." });
    if (!dims.some(([k]) => k === prefs.dim)) prefs.dim = dims[0][0];
    const body = el("div", { id: "jr-why-body" });
    const draw = () => {
      const rows = data["by_" + prefs.dim].slice();
      if (prefs.dim !== "weekday") rows.sort((a, b) => (val(b) ?? -1e12) - (val(a) ?? -1e12));
      const small = rows.some((r) => r.trades < 10);
      body.replaceChildren(JR.bars(rows.map((r) => ({ name: r.name, value: val(r), text: withUnit(val(r)),
        sub: `${trades(r.trades)}${wrText(r)}`, sub2: prefs.dim === "setup" ? [r.avg_r != null ? `середня ${show(r.avg_r)} R` : null, r.profit_factor != null ? `профіт-фактор ${plain(r.profit_factor)}` : null].filter(Boolean).join(", ") : "" })), { id: "jr-why-bars" }),
        small ? el("p", { class: "jr-note", text: "Менше ніж 10 угод у рядку це ще випадковість, а не закономірність." }) : "");
    };
    draw();
    return [el("div", { class: "jr-chips jr-dims", role: "radiogroup", "aria-label": "Розбивка за" }, dims.map(([v, t]) =>
      el("label", { class: "jr-chip" }, el("input", { type: "radio", name: "jr-st-dim", value: v, checked: v === prefs.dim, onchange: () => { prefs.dim = v; draw(); } }), el("span", { text: t })))), body];
  }

  // ---- календар днів
  function calendar(j) {
    const keys = Object.keys(data.days).sort();
    const last = keys[keys.length - 1];
    if (!calMonth || (last && !keys.some((k) => +k.slice(0, 4) === calMonth.y && +k.slice(5, 7) === calMonth.m + 1) && !calMonth.own)) calMonth = { y: +last.slice(0, 4), m: +last.slice(5, 7) - 1 };
    const host = el("div", { class: "jr-cal" });
    const render = () => {
      const { y, m } = calMonth;
      const lead = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
      const vals = Object.entries(data.days).filter(([k]) => +k.slice(0, 4) === y && +k.slice(5, 7) === m + 1).map(([, v]) => Math.abs(val(v) || 0));
      const max = Math.max(1e-9, ...vals);
      const cells = [];
      for (let i = 0; i < lead; i++) cells.push(el("div", { class: "jr-day is-blank", "aria-hidden": "true" }));
      let total = 0, tradesN = 0;
      const list = el("div", { class: "jr-daylist", "aria-live": "polite" });
      for (let d = 1; d <= days; d++) {
        const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const row = data.days[key], v = row ? val(row) : null;
        if (!row) { cells.push(el("div", { class: "jr-day" }, el("span", { class: "jr-day-n", text: String(d) }))); continue; }
        total += v || 0; tradesN += row.trades;
        const c = el("button", { type: "button", class: "jr-day has-data " + (v > 0 ? "is-pos" : v < 0 ? "is-neg" : ""), "data-day": key, onclick: () => openDay(key, c, list),
          "aria-label": `${d} ${MONTHS_G[m]}: ${trades(row.trades)}, ${withUnit(v)}. Показати угоди` },
          el("span", { class: "jr-day-n", text: String(d) }), el("span", { class: "jr-day-v", text: v == null ? "—" : show(v, prefs.unit === "pnl" ? 0 : 1) }));
        c.style.setProperty("--a", String(Math.abs(v || 0) / max)); c.style.setProperty("--i", String(d));
        cells.push(c);
      }
      const step = (d) => { const t = new Date(y, m + d, 1); calMonth = { y: t.getFullYear(), m: t.getMonth(), own: true }; render(); };
      host.replaceChildren(
        el("div", { class: "jr-cal-head" }, el("h2", { text: `${MONTH_NAMES[m]} ${y}` }), JR.iconBtn("left", "Попередній місяць", () => step(-1)), JR.iconBtn("right", "Наступний місяць", () => step(1))),
        el("p", { class: "jr-dim jr-cal-sum", text: tradesN ? `${trades(tradesN)}, результат ${withUnit(total)}` : "Угод у цьому місяці немає" }),
        el("div", { class: "jr-cal-week", "aria-hidden": "true" }, WEEK_SHORT.map((w) => el("span", { text: w }))),
        el("div", { class: "jr-cal-grid" }, cells), list);
    };
    render();
    return host;
  }

  /** Натиснутий день: одна угода відкривається одразу, кілька показуються списком під календарем. */
  async function openDay(key, cell, box) {
    const j = JR.currentJournal(), on = cell.getAttribute("aria-pressed") === "true";
    cell.parentNode.querySelectorAll("[aria-pressed]").forEach((c) => c.removeAttribute("aria-pressed"));
    box.replaceChildren();
    if (on) { JR.entries.close(); return; }
    cell.setAttribute("aria-pressed", "true");
    let list = [];
    try {
      for (let at = 0; ; at += 500) {
        const r = await JR.api.get(`/journals/${j.id}/entries?limit=500&offset=${at}`);
        list = list.concat(r.entries.filter((e) => { const day = window.JL.stats.effectiveDay(e.data), o = window.JL.stats.effectiveOutcome(e.data); return day && day.iso === key && o && o !== "open"; }));
        if (at + 500 >= r.total) break;
      }
    } catch (e) { JR.toast(e.message, "error"); return; }
    if (!box.isConnected) return;
    if (list.length === 1) { JR.entries.open(list[0].id); return; }
    box.replaceChildren(...list.map((e) => { const v = prefs.unit === "r" ? window.JL.stats.effectiveR(e.data) : prefs.unit === "pct" ? e.data.pct : e.data.pnl;
      return el("button", { type: "button", class: "jr-dayrow", onclick: () => JR.entries.open(e.id) }, el("b", { text: e.data.symbol || "Без назви" }), e.data.direction ? JR.fields.dir(e.data.direction) : null, el("span", { text: e.data.setup || "" }), el("strong", { class: "jr-num " + fmt.sign(v), text: withUnit(v == null ? null : v) })); }));
  }

  S.refresh = () => load();
  S.reset = () => { data = null; calMonth = null; prefs.own = false; seq++; };
})();
