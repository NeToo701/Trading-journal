/* Спільні дрібниці інтерфейсу для app.js і calendar.js. Увесь текст вставляється через textContent. */
(function () {
  "use strict";
  const SVG_NS = "http://www.w3.org/2000/svg";

  /* append / prepend / replaceChildren самі перетворюють null на текст «null». Пропускаємо порожні значення, щоб умовні блоки
     на кшталт `cond ? el(...) : null` нічого не друкували. */
  for (const proto of [Element.prototype, DocumentFragment.prototype]) {
    for (const name of ["append", "prepend", "replaceChildren"]) {
      const orig = proto[name];
      proto[name] = function (...nodes) { return orig.apply(this, nodes.filter((x) => x != null && x !== false)); };
    }
  }

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  }

  function svg(paths, opts) {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("viewBox", (opts && opts.box) || "0 0 12 12");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", (opts && opts.w) || "1.8");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    for (const d of paths) {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      s.append(p);
    }
    return s;
  }

  const IMPACT_LABEL = { high: "Високий вплив", medium: "Середній вплив", low: "Низький вплив", holiday: "Вихідний" };

  /* Три стовпчики: кількість зафарбованих і є «значенням», тому колір не єдина ознака. */
  function impactIcon(impact) {
    if (impact === "holiday") return el("span", { class: "imp imp-holiday", role: "img", "aria-label": IMPACT_LABEL.holiday, text: "вих." });
    return el("span", { class: "imp imp-" + impact, role: "img", "aria-label": IMPACT_LABEL[impact] || impact },
      el("i"), el("i"), el("i"));
  }

  /* «через 2 год 10 хв», «15 хв тому», «зараз» */
  function whenText(minutes) {
    const m = Math.round(minutes);
    const abs = Math.abs(m);
    const dur = abs < 1 ? "" : abs < 60 ? `${abs} хв`
      : abs < 24 * 60 ? `${Math.floor(abs / 60)} год${abs % 60 ? " " + (abs % 60) + " хв" : ""}`
      : `${Math.floor(abs / 1440)} дн${Math.floor((abs % 1440) / 60) ? " " + Math.floor((abs % 1440) / 60) + " год" : ""}`;
    if (abs < 1) return "зараз";
    return m > 0 ? `через ${dur}` : `${dur} тому`;
  }

  /* Іконки інтерфейсу (сітка 24 × 24). */
  const ICONS = {
    menu: ["M4 7h16M4 12h16M4 17h16"], more: ["M5 12h.01M12 12h.01M19 12h.01"], x: ["M6 6l12 12M18 6L6 18"], plus: ["M12 5v14M5 12h14"],
    left: ["M14.5 5.5 8 12l6.5 6.5"], right: ["M9.5 5.5 16 12l-6.5 6.5"], edit: ["M4 20h4L19 9l-4-4L4 16zM13 7l4 4"], filter: ["M4 6h16M7 12h10M10 18h4"],
    paste: ["M9 5H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5H15M9 3.5h6v3.5H9z"],
    cloud: ["M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1-.5 8.5z"], user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0"], image: ["M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 16l5-5 4 4 2-2 5 5M15 9.5h.01"],
  };
  const icon = (name) => { const s = svg(ICONS[name], { box: "0 0 24 24", w: name === "more" ? "3" : "1.7" }); s.setAttribute("class", "ic"); return s; };

  window.UI = { el, svg, icon, impactIcon, whenText, IMPACT_LABEL };
})();
