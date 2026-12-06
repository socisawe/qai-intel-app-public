/* Exploring a body of expertise: body -> areas -> subjects -> evidence.
   Loaded after understanding.js, whose helpers it uses (loadU, fRow, fList, more, sect, askLink, assetCard,
   drawChart, drawCalc, GROUPS, plural, enc). Each level is short by design: what is worth understanding,
   what has been learned, where to go deeper. Evidence sits underneath and is opened on request.
   The words come from data/understanding/areas/*.yaml; this file only lays them out. */
"use strict";

// What sort of claim a point is. Always shown in words; colour only repeats it.
const CLAIM = { general: "General knowledge", evidence: "Direct evidence", analogy: "From another industry", expert: "Expert judgment",
                synthesis: "Our interpretation", hypothesis: "Working hypothesis", question: "Unresolved" };
const claimTag = (U, p) => {
  let label = CLAIM[p.kind] || p.kind;
  if (p.by === "you") label = (p.refs || []).some((r) => (U.findings[r] || {}).st === "verified") ? "Your idea, confirmed by you" : "Your working idea";
  return `<span class="tag k-${esc(p.kind)}${p.by === "you" ? " k-yours" : ""}">${esc(label)}</span>`;
};
const evid = (U, refs, label) => (refs || []).length ? `<details class="ev"><summary>${esc(label || `Evidence (${refs.length})`)}</summary>${fList(U, refs, { clip: 200 })}</details>` : "";
const weakPill = (p) => p.weak ? `<p><span class="pill red">Rests partly on a contested or withdrawn finding</span></p>` : "";

function pointHTML(U, p) {
  return `<div class="pnt">${claimTag(U, p)}<p>${esc(p.text)}</p>${weakPill(p)}${evid(U, p.refs)}
    ${p.href ? `<a class="go" href="#${esc(p.href)}">${esc((p.label || "").split(": ").pop())} ›</a>` : ""}</div>`;
}
const pointsCard = (U, ps) => ps.length ? `<div class="card pnts">${ps.map((p) => pointHTML(U, p)).join("")}</div>` : "";
const areaOf = (b, sid) => (b.areas || []).find((a) => a.subjects.some((s) => s.id === sid));
const techKeep = (U, tech) => (i) => !tech || ((U.findings[i] || {}).tech || []).includes(tech);

// ---------- ways of seeing ----------
const VIEW_AFTER = [];   // functions to run once the page's HTML is in place
function viewHTML(U, v, key) {
  const head = `<div class="kicker">${esc(v.title || "")}</div>${v.kind ? claimTag(U, v) : ""}${v.note ? `<p class="muted vnote">${esc(v.note)}</p>` : ""}`;
  if (v.type === "asset") {
    const a = U.assets.find((x) => x.id === v.asset);
    if (!a) return "";
    VIEW_AFTER.push(() => (v.part === "calc" ? a.calculator && drawCalc(a.calculator, U) : a.chart && drawChart(a, U)));
    return `<div class="card" id="${v.part === "calc" ? "calc" : "chart"}"></div><a class="go out" href="#asset/${a.id}">Open the ${esc(a.name.toLowerCase())} ›</a>`;
  }
  if (v.type === "table") {
    VIEW_AFTER.push(() => tapRows(U, key, v.rows));
    return `<div class="card" id="${key}">${head}<div class="tw"><table class="vt"><thead><tr>${v.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>
      ${v.rows.map((r, i) => `<tr data-i="${i}"${(r.refs || []).length ? ' class="tap"' : ""}>${r.cells.map((c, j) => `<td>${esc(c)}${j === r.cells.length - 1 && (r.refs || []).length ? ' <span class="src">›</span>' : ""}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div><div class="vout muted">Rows marked › rest on stored findings. Tap one to see them.</div></div>`;
  }
  if (v.type === "timeline") {
    return `<div class="card" id="${key}">${head}<div class="tl">${v.items.map((it) => `<div class="tli"><div class="tlw">${esc(it.when)}</div>
      <div class="tlb">${it.kind ? claimTag(U, it) : ""}<p>${esc(it.text)}</p>${evid(U, it.refs, "Source")}</div></div>`).join("")}</div></div>`;
  }
  if (v.type === "bars") {
    VIEW_AFTER.push(() => tapRows(U, key, v.items, ".bar2"));
    const pct = (x) => Math.max(0, Math.min(100, 100 * x / v.max));
    return `<div class="card" id="${key}">${head}${v.items.map((it, i) => `<div class="bar2 tap${it.binding ? " bind" : ""}" data-i="${i}">
      <div class="row"><span>${esc(it.label)}</span><b>${it.low != null ? `${it.low} to ${it.value}` : it.value} <span class="muted">${esc(v.unit || "")}</span></b></div>
      <div class="trk">${it.low != null ? `<i class="rng" style="left:${pct(it.low)}%;width:${Math.max(1.5, pct(it.value) - pct(it.low))}%"></i>` : `<i style="width:${Math.max(1, pct(it.value))}%"></i>`}</div>
      ${it.binding ? `<span class="pill grey">This is the input that binds</span>` : ""}</div>`).join("")}
      ${v.foot ? `<p class="muted vnote">${esc(v.foot)}</p>` : ""}<div class="vout muted">Tap a bar for what it rests on.</div></div>`;
  }
  if (v.type === "slider") {
    const i = v.input, o = v.output;
    VIEW_AFTER.push(() => { const el = $(`#${key} input`), paint = () => { $(`#${key} .sv`).textContent = `${el.value}${i.unit || ""}`; $(`#${key} .so`).textContent = `${(el.value * o.per).toFixed(1)} ${o.unit}`; };
      el.addEventListener("input", paint); paint(); });
    return `<div class="card" id="${key}">${head}<div class="slider"><div class="row"><span>${esc(i.label)}</span><b class="sv"></b></div>
      <input type="range" min="${i.min}" max="${i.max}" value="${i.value}"><p>${esc(o.label)} <b class="so"></b></p></div>${evid(U, v.refs, "What this rests on")}</div>`;
  }
  if (v.type === "rivals") {
    const cell = { yes: ["Yes"], likely: ["Likely"], possible: ["Possible"], no: ["–"] };
    const m = v.matrix;
    return `<div class="card" id="${key}">${head}${v.items.map((it) => `<details class="rv"><summary><b>${esc(it.name)}</b><span class="tag k-${esc(it.strength)}">${esc(CLAIM[it.strength] || it.strength)}</span><br><span class="rvc">${esc(it.claim)}</span></summary>
        <p><span class="lbl">If this dominates</span> ${esc(it.predicts)}</p><p><span class="lbl">What we hold</span> ${esc(it.held)}</p>
        ${it.remedy ? `<p><span class="lbl">Points to</span> ${esc(it.remedy)}</p>` : ""}${weakPill(it)}${evid(U, it.refs)}</details>`).join("")}
      ${m ? `<div class="kicker" style="margin-top:14px">Which explanation plausibly applies where</div><span class="tag k-synthesis">Our interpretation</span>
        <div class="tw"><table class="vt mx"><thead><tr><th></th>${m.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>
        ${m.rows.map((r) => `<tr><td>${esc(r[0])}</td>${r.slice(1).map((c) => `<td class="c-${esc(c)}">${(cell[c] || [esc(c)])[0]}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}</div>`;
  }
  if (v.type === "loop") { VIEW_AFTER.push(() => drawLoop(U, key, v)); return `<div class="card" id="${key}">${head}<div class="lp"></div><div class="vout"></div>
      ${(v.breaks || []).length ? `<div class="kicker" style="margin-top:12px">Where the loop could be broken</div>${v.breaks.map((b) => `<a class="lrow" href="#${esc(b.href || "")}"><span>${esc(b.text)}<br><span class="muted">${esc(b.label || "")}</span></span><span class="muted">›</span></a>`).join("")}` : ""}</div>`; }
  return "";
}
const viewsHTML = (U, vs, prefix) => (vs || []).map((v, i) => viewHTML(U, v, `${prefix}${i}`)).join("");
function runViews() { while (VIEW_AFTER.length) { try { VIEW_AFTER.shift()(); } catch (e) { console.error(e); } } }

function tapRows(U, key, rows, sel = "tr.tap") {
  const box = $(`#${key}`); if (!box) return;
  box.addEventListener("click", (e) => { const el = e.target.closest(sel); if (!el || e.target.closest("a")) return;
    const r = rows[+el.dataset.i]; if (!(r.refs || []).length) return;
    box.querySelectorAll(".sel").forEach((x) => x.classList.remove("sel")); el.classList.add("sel");
    const out = box.querySelector(".vout"); out.classList.remove("muted"); out.innerHTML = fList(U, r.refs, { clip: 220 }); });
}

// A causal loop. States sit on a ring; each numbered link can be opened for what it rests on and for the
// rival explanation. A solid link has direct evidence; a dashed one is argued or inferred.
function drawLoop(U, key, v) {
  const box = $(`#${key}`); if (!box) return;
  const n = v.nodes.length, W = 340, bw = 122, bh = 50, rx = 104, ry = 104 + Math.max(0, n - 4) * 22, H = 2 * ry + bh + 26, cx = W / 2, cy = H / 2;
  const pos = v.nodes.map((nd, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return { ...nd, x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });
  const at = Object.fromEntries(pos.map((p) => [p.id, p]));
  const wrap = (s) => { const out = [""]; s.split(" ").forEach((w) => { if ((out[out.length - 1] + " " + w).trim().length > 17) out.push(w); else out[out.length - 1] = (out[out.length - 1] + " " + w).trim(); }); return out.slice(0, 3); };
  const clip = (p, q) => { const dx = q.x - p.x, dy = q.y - p.y, t = Math.min(dx ? (bw / 2 + 4) / Math.abs(dx) : 9, dy ? (bh / 2 + 4) / Math.abs(dy) : 9); return { x: p.x + dx * t, y: p.y + dy * t }; };
  let g = `<defs><marker id="${key}ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#55555c"/></marker></defs>`;
  v.edges.forEach((e, i) => { const p = at[e.from], q = at[e.into]; if (!p || !q) return;
    const s = clip(p, q), t = clip(q, p), mx = (s.x + t.x) / 2, my = (s.y + t.y) / 2, ox = mx - cx, oy = my - cy, ol = Math.hypot(ox, oy) || 1;
    const c = { x: mx + 16 * ox / ol, y: my + 16 * oy / ol }, m = { x: (s.x + 2 * c.x + t.x) / 4, y: (s.y + 2 * c.y + t.y) / 4 };
    g += `<g class="edge" data-i="${i}"><path d="M${s.x} ${s.y}Q${c.x} ${c.y} ${t.x} ${t.y}" fill="none" stroke="#55555c" stroke-width="2" ${e.kind === "evidence" ? "" : 'stroke-dasharray="5 4"'} marker-end="url(#${key}ah)"/>
      <circle cx="${m.x}" cy="${m.y}" r="20" fill="transparent"/><circle class="num" cx="${m.x}" cy="${m.y}" r="11" fill="#fff" stroke="#1c1c1e" stroke-width="1.5"/><text x="${m.x}" y="${m.y + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#1c1c1e">${i + 1}</text></g>`; });
  pos.forEach((p) => { const lines = wrap(p.label);
    g += `<rect x="${p.x - bw / 2}" y="${p.y - bh / 2}" width="${bw}" height="${bh}" rx="10" fill="#f2f2f5" stroke="#d1d1d6"/>` +
      lines.map((l, j) => `<text x="${p.x}" y="${p.y + 4 + (j - (lines.length - 1) / 2) * 14}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#1c1c1e">${esc(l)}</text>`).join(""); });
  box.querySelector(".lp").innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(v.title || "Causal loop")}">${g}</svg>
    <p class="legend"><span><i class="ln"></i>Direct evidence</span><span><i class="ln dash"></i>Argued or inferred</span></p>`;
  const out = box.querySelector(".vout");
  const show = (i) => { const e = v.edges[i]; box.querySelectorAll(".edge").forEach((x) => x.classList.toggle("sel", +x.dataset.i === i));
    out.innerHTML = `<div class="lpd"><p><b>${i + 1}. ${esc(at[e.from].label)} → ${esc(at[e.into].label.toLowerCase())}</b></p>${claimTag(U, e)}
      <p>${esc(e.basis)}</p>${e.rival ? `<p><span class="lbl">Another explanation</span> ${esc(e.rival)}</p>` : ""}${weakPill(e)}${evid(U, e.refs)}</div>
      <p class="muted" style="margin-top:6px">${v.edges.map((_, j) => `<a href="#" data-j="${j}" class="${j === i ? "on" : ""}">Link ${j + 1}</a>`).join(" · ")}</p>`; };
  box.addEventListener("click", (ev) => { const el = ev.target.closest(".edge"), a = ev.target.closest("a[data-j]");
    if (a) { ev.preventDefault(); show(+a.dataset.j); } else if (el) show(+el.dataset.i); });
  show(0);
}

// ---------- studied accounts ----------
// Sections of the app's deliberate studies (data/studies in the private repo), each placed on one subject
// or area and shown there in full. Other subjects they bear on show a pointer. Figures come drawn from the
// index; the three models below are small calculators whose formulas are stated in the studies themselves.
const secId = (id) => "sec-" + String(id).replace(/[^a-z0-9-]/gi, "-");
const clipT = (t, n) => (t || "").length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : (t || "");
const monthYear = (d) => { const x = new Date(d); return isNaN(x) ? "" : x.toLocaleDateString(undefined, { month: "long", year: "numeric" }); };
const shortLabel = (l) => String(l || "").split(": ").pop();

function accountHTML(secs) {
  return (secs || []).map((s) => `<div class="card acct" id="${secId(s.id)}"><h2>${esc(s.title)}</h2><div class="md">${md(s.md)}</div>
    <p class="muted from">From the study <i>${esc(s.study_title)}</i>, ${esc(monthYear(s.as_of))}${(s.also || []).length ? `. Bears also on ${s.also.map((a) => `<a href="#${esc(a.href)}">${esc(shortLabel(a.label))}</a>`).join(", ")}` : ""}.</p></div>`).join("");
}
function mentionsHTML(secs) {
  if (!(secs || []).length) return "";
  return sect("Studied under other subjects") + `<div class="card list">${secs.map((m) => `<a class="lrow" href="#${esc(m.href)}"><span><b>${esc(m.title)}</b><br>
    <span class="muted">${esc(clipT(m.lead, 140))}<br>In ${esc(shortLabel(m.label))}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
}
// Progressive depth: a paragraph that opens with a bold label shows the label and its first sentence (the
// claim) and folds the rest. "Our reading" stays open. A paragraph is left whole if it cannot be cut cleanly.
function foldPoints(box) {
  box.querySelectorAll(".acct .md > p, .acct .md > ul > li").forEach((p) => {
    const b = p.firstElementChild;
    if (!b || b.tagName !== "STRONG" || p.firstChild !== b || /^our reading/i.test(b.textContent)) return;
    const html = p.innerHTML, after = html.indexOf("</strong>") + 9, m = /[.;:]\s+(?=[A-Z0-9(“"])/.exec(html.slice(after));
    if (!m) return;
    const cut = after + m.index + 1, head = html.slice(0, cut), rest = html.slice(cut).trim();
    if (head.slice(after).includes("<") || rest.length < 60) return;
    const d = document.createElement("details"); d.className = "pt";
    d.innerHTML = `<summary>${head}</summary><p>${rest}</p>`;
    if (p.tagName === "LI") { p.innerHTML = ""; p.append(d); } else p.replaceWith(d);
  });
}
// A table of four or more columns is too wide for a phone: each row becomes a block, named by its first
// cell, with every other cell labelled by its column.
function stackTables(box) {
  box.querySelectorAll(".acct .md table").forEach((t) => {
    const heads = [...t.querySelectorAll("thead th")].map((th) => th.innerHTML);
    if (heads.length < 4) return;
    const div = document.createElement("div"); div.className = "stack";
    div.innerHTML = [...t.querySelectorAll("tbody tr")].map((tr) => { const c = [...tr.children].map((td) => td.innerHTML.trim());
      return `<div class="srow"><div class="sh">${c[0]}</div>${c.slice(1).map((x, i) => x ? `<div class="sc"><span class="sl">${heads[i + 1]}</span> ${x}</div>` : "").join("")}</div>`; }).join("");
    t.replaceWith(div);
  });
}
function fillStudies(U, query) {
  foldPoints(document.querySelector("#view"));
  stackTables(document.querySelector("#view"));
  document.querySelectorAll("#view [data-fig]").forEach((el) => {
    const f = (U.figures || {})[el.dataset.fig]; if (!f) return el.remove();
    el.className = "fig";
    el.innerHTML = `<div class="fh">${esc(f.title)}</div>${DOMPurify.sanitize(f.svg, { USE_PROFILES: { svg: true } })}${f.note ? `<p class="fn">${esc(f.note)}</p>` : ""}`;
  });
  document.querySelectorAll("#view [data-model]").forEach((el) => { const m = MODELS[el.dataset.model], spec = (U.models || {})[el.dataset.model]; if (!m && !spec) return el.remove();
    el.className = "model"; try { m ? m(el) : specModel(el, spec); } catch (e) { console.error(e); el.remove(); } });
  const want = new URLSearchParams(query || "").get("s"), el = want && document.getElementById(secId(want));
  if (el) { el.scrollIntoView({ block: "start" }); el.classList.add("lit"); }  // not "hl": that class belongs to the risk grid's labels
}

// A model: sliders in, a sentence (and sometimes a small picture) out. paint(values) returns {labels, html}.
function modelUI(el, title, inputs, paint) {
  el.innerHTML = `<div class="kicker">${esc(title)}</div>${inputs.map(([k, label, min, max, val, step]) => `<div class="slider"><div class="row"><span>${esc(label)}</span><b data-v="${k}"></b></div>
    <input data-k="${k}" type="range" min="${min}" max="${max}" step="${step || 1}" value="${val}" aria-label="${esc(label)}"></div>`).join("")}<div class="mout"></div>`;
  const draw = () => { const v = Object.fromEntries([...el.querySelectorAll("input")].map((i) => [i.dataset.k, +i.value])), r = paint(v);
    for (const [k, t] of Object.entries(r.labels)) el.querySelector(`[data-v="${k}"]`).textContent = t;
    el.querySelector(".mout").innerHTML = r.html; };
  el.addEventListener("input", draw); draw();
}
const yrs = (n) => `${n} year${n === 1 ? "" : "s"}`;
const dist = (km) => km < 1 ? `${Math.round(km * 1000)} m` : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km).toLocaleString()} km`;
const MODELS = {
  // Mosca's inequality: exposed if now + shelf life + migration time > arrival.
  mosca(el) {
    modelUI(el, "Model: when recorded data becomes readable", [["x", "Data must stay secret for", 1, 40, 10], ["y", "Migration takes", 1, 20, 8], ["z", "Code-breaking machine arrives", 2028, 2050, 2035]], ({ x, y, z }) => {
      const now = 2026, done = now + y, safe = done + x, gap = safe - z, end = Math.max(safe, z) + 2, sc = 324 / (end - now), X = (t) => 8 + (t - now) * sc;
      const pic = `<svg viewBox="0 0 340 62" width="100%" role="img" aria-label="Migration, secrecy period and arrival on a time line">
        <rect x="8" y="20" width="${Math.max(X(done) - 8, 2)}" height="14" rx="3" fill="#9dc8f7"><title>Migration, ${now} to ${done}</title></rect>
        <rect x="${X(done) + 1}" y="20" width="${Math.max(X(safe) - X(done) - 1, 2)}" height="14" rx="3" fill="#257de0"><title>Last secrets protected until ${safe}</title></rect>
        <line x1="${X(z)}" y1="10" x2="${X(z)}" y2="44" stroke="#f47230" stroke-width="3"/>
        <text x="${Math.min(Math.max(X(z), 40), 300)}" y="57" font-size="11" text-anchor="middle" fill="#1c1c1e">machine, ${z}</text>
        <text x="8" y="13" font-size="11" fill="#6e6e73">${now}</text><text x="332" y="13" font-size="11" fill="#6e6e73" text-anchor="end">${end}</text></svg>
        <p class="legend"><span><i style="background:#9dc8f7"></i>Migrating</span><span><i style="background:#257de0"></i>Last secrets still need protecting</span></p>`;
      const html = gap > 0
        ? `Migration ends in <b>${done}</b>; data it protects must stay secret until <b>${safe}</b>. A machine in <b>${z}</b> arrives <b>${yrs(gap)} too early</b>: anything recorded from <b>${Math.max(now, z - x)}</b> until ${done} on unmigrated systems can be read while it still matters.${z < done ? ` Systems not yet migrated are also open to live forgery from ${z} to ${done}.` : ""}`
        : `Migration ends in <b>${done}</b> and the last secrets it protects expire in <b>${safe}</b>, ${yrs(-gap)} before a machine in <b>${z}</b>. No exposure on these numbers, except for anything recorded before migration and still secret.`;
      return { labels: { x: yrs(x), y: yrs(y), z: String(z) }, html: pic + `<p>${html}</p>` };
    });
  },
  // Jammer reach: free-space loss at L1, capped by the radio horizon. Jammer 10 m above ground.
  jammer(el) {
    modelUI(el, "Model: how far a jammer denies GPS", [["p", "Jammer power", -2, 3, 0, 0.5], ["m", "Margin the receiver tolerates", 20, 70, 40], ["h", "Receiver height", 0, 120, 0]], ({ p, m, h }) => {
      const W = 10 ** p, hm = h === 0 ? 2 : h * 100, need = -128.5 + m, loss = 10 * Math.log10(W * 1000) - need;
      const free = 10 ** ((loss - 96.4) / 20), horizon = 4.12 * (Math.sqrt(10) + Math.sqrt(hm)), r = Math.min(free, horizon);
      const pw = W >= 1000 ? `${W / 1000} kW` : W >= 1 ? `${+W.toPrecision(2)} W` : `${+(W * 1000).toPrecision(2)} mW`;
      return { labels: { p: pw, m: `${m} dB${m >= 55 ? " (adaptive antenna)" : ""}`, h: h === 0 ? "on the ground" : `${(hm).toLocaleString()} m` },
        html: `<p>Denied out to about <b>${dist(r)}</b>, limited by ${free < horizon ? "the signal's spreading loss" : `the radio horizon (${dist(horizon)})`}. In open space the same jammer would reach ${dist(free)}.</p>
          <p class="muted">An ordinary receiver tolerates roughly 25 to 40 dB of jamming over the signal; an adaptive antenna array adds tens of dB. Terrain and buildings shorten the range on the ground; height lengthens it.</p>` };
    });
  },
  // Unaided inertial error from a constant gyro bias, with the 84.4-minute Schuler oscillation.
  ins(el) {
    modelUI(el, "Model: drift of an inertial navigator left alone", [["b", "Gyro bias", -4, 1, -2, 0.25], ["t", "Time without fixes", 0.25, 24, 1, 0.25]], ({ b, t }) => {
      const bias = 10 ** b, R = 6.371e6, ws = 2 * Math.PI / (84.4 * 60), rad = bias * Math.PI / 180 / 3600;
      const err = (hrs) => { const s = hrs * 3600; return R * rad * (s - Math.sin(ws * s) / ws) / 1000; };
      const grade = bias <= 0.001 ? "strategic grade" : bias <= 0.03 ? "navigation grade" : bias <= 10 ? "tactical grade" : "consumer grade";
      const pts = Array.from({ length: 61 }, (_, i) => [i * t / 60, err(i * t / 60)]), top = err(t) || 1;
      const pic = `<svg viewBox="0 0 340 70" width="100%" role="img" aria-label="Error growth over the chosen time"><polyline fill="none" stroke="#257de0" stroke-width="2" points="${pts.map(([x, y]) => `${8 + x / t * 324},${62 - y / top * 42}`).join(" ")}"/>
        <line x1="8" y1="62" x2="332" y2="62" stroke="#c9c9c9"/><text x="332" y="12" font-size="11" text-anchor="end" fill="#1c1c1e">${dist(top)}</text><text x="8" y="12" font-size="11" fill="#6e6e73">error</text></svg>`;
      return { labels: { b: `${bias < 0.01 ? bias.toPrecision(1) : +bias.toPrecision(2)} °/h (${grade})`, t: t < 1 ? `${Math.round(t * 60)} min` : `${t} h` },
        html: pic + `<p>After ${t < 1 ? `${Math.round(t * 60)} minutes` : t === 1 ? "1 hour" : `${t} hours`} the gyro bias alone puts the position about <b>${dist(err(t))}</b> out. The wobble is the 84-minute Schuler oscillation.</p><p class="muted">Gyro bias only; real units add accelerometer and alignment errors, so this is a lower bound.</p>` };
    });
  },
};

// ---------- models described as data ----------
// A study or an answer can carry a model as a small JSON description: inputs, arithmetic, what to show.
// intel/models.py in the private repo checks each one and holds the same arithmetic and number formats.
const MFUN = { min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log10: Math.log10, log2: Math.log2,
  ceil: Math.ceil, floor: Math.floor, round: (x) => Math.floor(x + 0.5), pow: Math.pow, if: (c, a, b) => (c ? a : b) };
function evalExpr(src, env) {
  const s = String(src).trim(), re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_]\w*)|(<=|>=|==|!=|[-+*\/^()<>,]))/y, toks = [];
  while (re.lastIndex < s.length) { const m = re.exec(s); if (!m) throw new Error("cannot read expression"); toks.push(m[1] !== undefined ? ["num", m[1]] : m[2] !== undefined ? ["name", m[2]] : ["op", m[3]]); }
  let pos = 0;
  const peek = () => (pos < toks.length ? toks[pos] : ["end", ""]);
  const take = (v) => { const t = peek(); if (v !== undefined && t[1] !== v) throw new Error(`expected ${v}`); pos += 1; return t; };
  const compare = () => { let a = add(); while (["<", "<=", ">", ">=", "==", "!="].includes(peek()[1])) { const op = take()[1], b = add();
    a = +({ "<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b, "==": a === b, "!=": a !== b })[op]; } return a; };
  const add = () => { let a = mul(); while (peek()[1] === "+" || peek()[1] === "-") a = take()[1] === "+" ? a + mul() : a - mul(); return a; };
  const mul = () => { let a = unary(); while (peek()[1] === "*" || peek()[1] === "/") a = take()[1] === "*" ? a * unary() : a / unary(); return a; };
  const unary = () => { if (peek()[1] === "-") { take(); return -unary(); } return power(); };
  const power = () => { const a = atom(); if (peek()[1] === "^") { take(); return a ** unary(); } return a; };
  const atom = () => { const [kind, v] = take();
    if (kind === "num") return parseFloat(v);
    if (kind === "name") {
      if (peek()[1] === "(") { if (!Object.prototype.hasOwnProperty.call(MFUN, v)) throw new Error(`unknown function ${v}`);
        take("("); const args = [compare()]; while (peek()[1] === ",") { take(); args.push(compare()); } take(")"); return +MFUN[v](...args); }
      if (!Object.prototype.hasOwnProperty.call(env, v)) throw new Error(`unknown name ${v}`);
      return +env[v]; }
    if (v === "(") { const a = compare(); take(")"); return a; }
    throw new Error(`unexpected ${v}`); };
  const out = compare();
  if (pos !== toks.length) throw new Error("unexpected end");
  return out;
}
const supDigits = (e) => String(e).replace(/[-0-9]/g, (c) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(c)]);
function showNum(v, how, unit) {
  const u = unit ? ` ${unit}` : "", g = (x, n) => String(+x.toPrecision(n)), a = Math.abs(v);
  if (Number.isNaN(v)) return "–";
  if (!Number.isFinite(v)) return v > 0 ? "no limit" : "none";
  if (how === "int") return Math.round(v).toLocaleString("en-US") + u;
  if (how === "pct") { const p = v * 100; return (Math.abs(p) >= 10 ? p.toFixed(0) : g(p, 2)) + "%"; }
  if (how === "x") return (a >= 100 ? Math.round(v).toLocaleString("en-US") : g(v, 3)) + "×";
  if (how === "money") { for (const [sc, n] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]]) if (a >= sc) return `$${g(v / sc, 3)} ${n}`; return `$${g(v, 3)}`; }
  if (how === "time") { for (const [sc, n] of [[31557600, "years"], [86400, "days"], [3600, "hours"], [60, "minutes"], [1, "s"], [1e-3, "ms"], [1e-6, "µs"], [1e-9, "ns"]]) if (a >= sc * 0.9995) return `${g(v / sc, 3)} ${n}`;
    return v === 0 ? "0 s" : `${g(v, 2)} s`; }
  if (how === "sci" || (v !== 0 && (a >= 1e9 || a < 1e-3))) {
    if (v === 0) return "0" + u;
    let e = Math.floor(Math.log10(a) + 1e-12), m = v / 10 ** e;
    if (Math.round(m * 10) / 10 >= 10) { m /= 10; e += 1; }
    return (Math.abs(m - 1) < 0.05 ? `10${supDigits(e)}` : `${m.toFixed(1)}×10${supDigits(e)}`) + u; }
  return (a >= 1000 ? Math.round(v).toLocaleString("en-US") : g(v, 3)) + u;
}
function specModel(el, spec) {
  const ins = spec.inputs || [], fmt = Object.fromEntries(ins.map((i) => [i.id, [i.show, i.unit]]));
  modelUI(el, /^model/i.test(spec.title || "") ? spec.title : `Model: ${spec.title || ""}`, ins.map((i) => [i.id, i.label, i.min, i.max, i.value, i.step]), (raw) => {
    const env = {}, labels = {};
    for (const i of ins) { env[i.id] = i.scale === "log10" ? 10 ** raw[i.id] : raw[i.id]; labels[i.id] = showNum(env[i.id], i.show, i.unit); }
    let html;
    try {
      for (const [k, e] of spec.let || []) env[k] = evalExpr(e, env);
      const rows = (spec.outputs || []).map((o) => `<div class="row mo"><span>${esc(o.label)}</span><b>${esc(showNum(evalExpr(o.value, env), o.show, o.unit))}</b></div>`).join("");
      const text = String(spec.text || "").replace(/\{(\w+)(?::(\w+))?\}/g, (_, n, how) => (Object.prototype.hasOwnProperty.call(env, n) ? showNum(env[n], how || (fmt[n] || ["num"])[0], how ? "" : (fmt[n] || ["", ""])[1]) : ""));
      html = rows + (text ? `<p>${esc(text)}</p>` : "");
    } catch (e) { html = `<p class="muted">The model cannot be worked at these settings.</p>`; }
    return { labels, html: html + (spec.note ? `<p class="muted">${esc(spec.note)}</p>` : "") };
  });
}
// Answers carry a model as a fenced block; md() turns it into .model[data-spec], and this fills it in wherever it appears.
function initModels(root) {
  (root || document).querySelectorAll(".model[data-spec]:not([data-on])").forEach((el) => { el.dataset.on = "1";
    try { specModel(el, JSON.parse(el.dataset.spec)); } catch (e) { console.error(e); el.hidden = true; } });
}

// ---------- home ----------
async function exploreHome() {
  const U = await loadU().catch(() => null);
  if (!U || !U.bodies.some((b) => b.areas)) return screenUnderstanding();
  frame({ title: "Understanding", sub: "Seven bodies of expertise, and what the app has built in each", tab: "und" });
  await loadAll();
  const waiting = U.sources.reduce((n, s) => n + (s.waiting || 0), 0);
  let h = `<div class="wrap techs"><a class="chip on" href="#understanding">All technologies</a>${U.technologies.filter((t) => t.n).map((t) => `<a class="chip" href="#tech/${t.id}">${esc(t.name)}</a>`).join("")}</div>`;
  h += sect("Bodies of expertise");
  h += `<div class="card list">${U.bodies.map((b) => `<a class="lrow body" href="#body/${b.id}"><span><b>${esc(b.name)}</b><br><span class="asks">${esc(b.asks)}</span>
    <br><span class="muted">${(b.areas || []).map((a) => esc(a.name)).join(" · ")}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
  if ((U.studies || []).length) h += sect("Studied in depth") + U.studies.map((st) => `<div class="card"><h2>${esc(st.title)}</h2><p class="muted">${esc(st.summary)}</p>
    <div class="wrap" style="margin-top:8px">${st.sections.filter((x, i, all) => all.findIndex((y) => y.href.split("?")[0] === x.href.split("?")[0]) === i).map((x) => `<a class="chip" href="#${esc(x.href)}">${esc(shortLabel(x.label))}</a>`).join("")}</div></div>`).join("");
  h += sect("Data and models", "Working instruments built from earlier research. You can explore them; the model can use them.");
  h += U.assets.slice(0, 3).map(assetCard).join("") + `<a class="card link" href="#assets">All ${U.assets.length} assets ›</a>`;
  if ((U.readings || []).length) h += sect("Readings and investigations") + `<a class="card link" href="#readings">${plural(U.readings.filter((r) => r.kind === "investigation").length, "investigation")} and ${plural(U.readings.filter((r) => r.kind !== "investigation").length, "close reading")}, by subject ›</a>`;
  h += sect("Living assessments");
  h += `<a class="card link" href="#threads">${(S.threads || []).length} standing questions, each with a current position, its assumptions and dated expectations ›</a>`;
  h += sect("Sources and experts");
  h += `<a class="card link" href="#people">${U.sources.length} curated sources · ${U.experts.length} named people${waiting ? ` · ${waiting} posts collected and waiting` : ""} ›</a>`;
  h += `<p class="muted" style="margin:14px 6px">${Object.values(U.findings).filter((f) => f.st !== "retracted").length} findings held, as of ${ago(U.generated_at)}.</p>`;
  view(h);
}

// ---------- a body ----------
async function exploreBody(id, query) {
  await loadAll();
  const U = await loadU();
  const b = U.bodies.find((x) => x.id === id);
  if (!b) return exploreHome();
  if (!b.areas) return screenBody(id, query);
  const tech = new URLSearchParams(query || "").get("t") || "", keep = techKeep(U, tech), tq = tech ? "?t=" + tech : "";
  frame({ title: b.name, small: true, sub: b.asks, back: "#understanding", tab: "und" });
  const all = [...new Set(b.areas.flatMap((a) => a.ids).concat(b.unsorted))];
  const techs = U.technologies.map((t) => [t, all.filter((i) => ((U.findings[i] || {}).tech || []).includes(t.id)).length]).filter(([, n]) => n);
  let h = tech ? "" : `<p class="lede">${esc(b.lede)}</p>`;
  h += `<div class="wrap techs"><a class="chip${tech ? "" : " on"}" href="#body/${b.id}">All</a>${techs.map(([t]) => `<a class="chip${tech === t.id ? " on" : ""}" href="#body/${b.id}?t=${t.id}">${esc(t.name)}</a>`).join("")}</div>`;
  h += sect(tech ? "Areas, for this technology" : "Areas");
  h += b.areas.map((a) => { const n = a.ids.filter(keep).length; if (tech && !n) return "";
    return `<div class="card area"><a class="ah" href="#area/${b.id}.${a.id}${tq}"><h2>${esc(a.name)} <span class="muted">›</span></h2><p>${esc(a.line)}</p></a>
      <div class="wrap">${a.subjects.filter((s) => !tech || s.ids.some(keep)).map((s) => `<a class="chip" href="#subject/${b.id}.${s.id}${tq}">${esc(s.name)}</a>`).join("")}</div></div>`; }).join("");
  if (!tech) {
    const studied = b.areas.flatMap((a) => [...(a.account || []).map((x) => [x, `area/${b.id}.${a.id}`, a.name]),
      ...a.subjects.flatMap((x2) => (x2.account || []).map((x) => [x, `subject/${b.id}.${x2.id}`, x2.name]))]);
    if (studied.length) h += sect("Studied in depth") + `<div class="card list">${studied.map(([x, href, where]) => `<a class="lrow" href="#${href}?s=${enc(x.id)}"><span><b>${esc(x.title)}</b><br><span class="muted">${esc(where)}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
    if ((b.learned || []).length) h += sect("What we have learned", "A few points that change how the rest should be read. Each says what kind of claim it is.") + pointsCard(U, b.learned);
    if ((b.changed || []).length) h += sect("What has changed") + `<div class="card">${b.changed.map((c) => `<p class="q"><b>${esc(c.date || "")}</b> ${esc(c.text)}</p>`).join("")}</div>`;
    const as = U.assets.filter((a) => b.assets.includes(a.id)), ms = (S.threads || []).filter((m) => b.threads.includes(m.id));
    if (as.length || ms.length) h += sect("Instruments and assessments") + `<div class="card list">${as.map((a) => `<a class="lrow" href="#asset/${a.id}"><span><b>${esc(a.name)}</b><br><span class="muted">${esc(a.purpose)}</span></span><span class="muted">›</span></a>`).join("")}
      ${ms.map((m) => `<a class="lrow" href="#thread/${m.id}"><span><span class="muted">Living assessment</span><br>${esc(m.question)}</span><span class="muted">›</span></a>`).join("")}</div>`;
    const rb = readingsOn(U, b.id);
    if (rb.length) h += `<a class="card link" href="#readings?on=${b.id}">Readings and investigations on this body (${rb.length}) ›</a>`;
    const qs = ((S.status || {}).questions || []).filter((q) => b.questions.includes(q.id));
    if (qs.length) h += `<details class="fold"><summary class="sect">Research questions in progress (${qs.length})</summary><div class="card">${qs.map((q) => `<p class="q"><span class="muted">${esc(q.id)}</span> ${esc(q.plain || q.text)}</p>`).join("")}<a class="btn light" href="#questions">All questions</a></div></details>`;
    if (b.experts.length) h += `<details class="fold"><summary class="sect">People and sources behind this</summary><div class="wrap">${b.experts.map(([n, c]) => `<a class="chip" href="#expert/${enc(n)}">${esc(n)} <b>${c}</b></a>`).join("")}</div>
      <p class="muted" style="margin:8px 4px">Sources: ${b.sources.map(([n, c]) => `${esc(n)} (${c})`).join(", ")}</p></details>`;
    if (b.unsorted.length) h += `<a class="card link" href="#subject/${b.id}._">${plural(b.unsorted.length, "finding")} not yet placed in a subject ›</a>`;
    h += askLink(`Within ${b.name}: `, "Consult on this body");
  }
  view(h);
}

// ---------- an area ----------
function evidenceFold(U, ids, label) {
  if (!ids.length) return "";
  let h = `<details class="fold"><summary class="sect">${esc(label)} (${ids.length})</summary>`;
  for (const [g, name, note] of GROUPS) { const mine = ids.filter((i) => U.findings[i] && U.findings[i].g === g);
    if (mine.length) h += `<div class="sect sub">${name} (${mine.length})</div><p class="muted sectnote">${esc(note)}</p><div class="card">${more(U, mine, 8)}</div>`; }
  return h + `</details>`;
}

async function exploreArea(arg, query) {
  const U = await loadU();
  const [bid, aid] = String(arg || "").split(".");
  const b = U.bodies.find((x) => x.id === bid), a = b && (b.areas || []).find((x) => x.id === aid);
  if (!a) return exploreBody(bid, query);
  const tech = new URLSearchParams(query || "").get("t") || "", keep = techKeep(U, tech), tq = tech ? "?t=" + tech : "";
  frame({ title: a.name, small: true, sub: `${b.name}${tech ? " · " + (U.technologies.find((t) => t.id === tech) || {}).name : ""}`, back: `#body/${bid}${tq}`, tab: "und" });
  let h = `<p class="lede">${esc(a.overview || a.line)}</p>`;
  if (!tech) h += accountHTML(a.account);
  h += sect("Explore");
  h += `<div class="card list">${a.subjects.map((s) => { const n = s.ids.filter(keep).length;
    return `<a class="lrow" href="#subject/${bid}.${s.id}${tq}"><span><b>${esc(s.name)}</b><br><span class="muted">${esc(s.line)}</span>${(s.account || []).length ? `<br><span class="st">Studied: ${s.account.map((x) => esc(x.title)).join("; ")}</span>` : ""}</span><span class="pill ${n ? "blue" : "grey"}">${n || "–"}</span></a>`; }).join("")}</div>`;
  h += viewsHTML(U, a.views, "av");
  const as = U.assets.filter((x) => a.assets.includes(x.id));
  if (as.length) h += sect("Instruments") + `<div class="card list">${as.map((x) => `<a class="lrow" href="#asset/${x.id}"><span><b>${esc(x.name)}</b><br><span class="muted">${plural(x.rows, "entry").replace("entrys", "entries")}, resting on ${plural(x.refs, "finding")}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
  if (a.points.length) h += sect((a.account || []).length ? "From recent sources" : "What we have learned") + pointsCard(U, a.points);
  if ((a.changed || []).length) h += sect("What has changed") + `<div class="card">${a.changed.map((c) => `<p class="q"><b>${esc(c.date || "")}</b> ${esc(c.text)}</p>`).join("")}</div>`;
  if (a.links.length) h += sect("Connected to") + `<div class="card list">${a.links.map((l) => `<a class="lrow" href="#${esc(l.href || "understanding")}"><span><b>${esc(l.label || l.to)}</b><br><span class="muted">${esc(l.why || "")}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
  if (!tech) h += mentionsHTML(a.mentions);
  if (a.open.length) h += sect("Uncertain, and worth investigating") + `<div class="card">${a.open.map((q) => `<p class="q">${esc(q)} <a href="#ask?about=${enc(q)}">Ask ›</a></p>`).join("")}</div>`;
  h += evidenceFold(U, a.ids.filter(keep), "All evidence in this area");
  h += askLink(`On ${a.name.toLowerCase()} (${b.name}): `, "Consult on this area");
  view(h); runViews(); fillStudies(U, query);
}

// ---------- a subject ----------
async function exploreSubject(arg, query) {
  const U = await loadU();
  const [bid, sid] = String(arg || "").split(".");
  const b = U.bodies.find((x) => x.id === bid);
  if (!b || !b.areas || sid === "_") return screenSubject(arg, query);
  const a = areaOf(b, sid), s = a && a.subjects.find((x) => x.id === sid);
  if (!s) return exploreBody(bid, query);
  const tech = new URLSearchParams(query || "").get("t") || "", tq = tech ? "?t=" + tech : "";
  const ids = s.ids.filter(techKeep(U, tech));
  frame({ title: s.name, small: true, sub: `${b.name} · ${a.name}`, back: `#area/${bid}.${a.id}${tq}`, tab: "und" });
  const acc = s.account || [];
  let h = `<p class="lede">${esc(s.line)}</p>` + accountHTML(acc);
  if (s.points.length) h += sect(acc.length ? "From recent sources" : "What we have learned") + pointsCard(U, s.points);
  h += viewsHTML(U, s.views, "sv");
  h += mentionsHTML(s.mentions);
  const rs = readingsOn(U, `${bid}/${sid}`);
  if (rs.length) h += sect(`Readings (${rs.length})`) + readingRows(rs);
  if (!ids.length && !s.points.length && !acc.length) h += `<div class="empty">Nothing of our own is held on this yet. Consult can still explain it from general knowledge, and will say that is what it is doing.</div>`;
  for (const [g, label, note] of GROUPS) { const mine = ids.filter((i) => U.findings[i] && U.findings[i].g === g);
    if (mine.length) h += sect(`${label} (${mine.length})`, note) + `<div class="card">${more(U, mine, 6)}</div>`; }
  const sibs = a.subjects.filter((x) => x.id !== sid);
  h += sect("Nearby") + `<div class="wrap">${sibs.map((x) => `<a class="chip" href="#subject/${bid}.${x.id}${tq}">${esc(x.name)}</a>`).join("")}</div>`;
  const rel = a.links.filter((l) => l.href);
  if (rel.length) h += `<div class="card list" style="margin-top:10px">${rel.map((l) => `<a class="lrow" href="#${esc(l.href)}"><span><b>${esc(l.label)}</b><br><span class="muted">${esc(l.why || "")}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
  h += askLink(`On "${s.name}" (${b.name}, ${a.name}): `, "Consult on this subject");
  view(h); runViews(); fillStudies(U, query);
}

// ---------- readings and investigations ----------
// Close readings of single sources, and the app's own investigations across many. Listed from the
// Understanding index; the text itself is fetched only when one is opened.
function subjectNames(U) {
  const m = {};
  for (const b of U.bodies) for (const a of b.areas || []) for (const s of a.subjects) m[`${b.id}/${s.id}`] = [b, s];
  return m;
}
const READ_KIND = { investigation: ["Investigation", "purple"], reading: ["Reading", "blue"] };
function readingRows(list) {
  return `<div class="card list">${list.map((r) => { const [k, c] = READ_KIND[r.kind] || READ_KIND.reading;
    const by = r.kind === "investigation" ? "" : r.authors.split(/[.;]/)[0];
    return `<a class="lrow" href="#reading/${enc(r.slug)}"><span><b>${esc(r.title)}</b><br><span class="muted"><span class="pill ${c}">${k}</span> ${esc(by.length > 60 ? by.slice(0, 58) + "…" : by)}${r.published ? (by ? " · " : "") + esc(String(r.published).slice(0, 7)) : ""}</span></span><span class="muted">›</span></a>`; }).join("")}</div>`;
}
const readingsOn = (U, key) => (U.readings || []).filter((r) => !key || r.bears_on.some((x) => x === key || x.startsWith(key + "/")))
  .sort((x, y) => (x.kind === y.kind ? String(y.published).localeCompare(String(x.published)) : x.kind === "investigation" ? -1 : 1));

async function screenReadings(_, query) {
  const U = await loadU();
  const on = new URLSearchParams(query || "").get("on") || "", names = subjectNames(U);
  const b = on && U.bodies.find((x) => x.id === on.split("/")[0]), sub = names[on];
  frame({ title: "Readings", small: true, sub: sub ? `On ${sub[1].name}` : b ? `On ${b.name}` : "Close readings of single sources, and the app's investigations across many", back: sub ? `#subject/${on.replace("/", ".")}` : b ? `#body/${b.id}` : "#understanding", tab: "und" });
  const list = readingsOn(U, on);
  if (!list.length) return view(`<div class="empty">No readings bear on this yet.</div>`);
  const inv = list.filter((r) => r.kind === "investigation"), rd = list.filter((r) => r.kind !== "investigation");
  let h = "";
  if (inv.length) h += sect(`Investigations (${inv.length})`, "The app's own analyses across many sources. Each labels what is established and what is its own inference.") + readingRows(inv);
  if (rd.length) h += sect(`Readings (${rd.length})`, "One source each, read closely. The author's argument, with the app's notes marked as such.") + readingRows(rd);
  if (!on) {
    const used = U.bodies.filter((x) => readingsOn(U, x.id).length);
    h += sect("By body") + `<div class="wrap">${used.map((x) => `<a class="chip" href="#readings?on=${x.id}">${esc(x.name)} <b>${readingsOn(U, x.id).length}</b></a>`).join("")}</div>`;
  }
  view(h);
}

async function screenReading(slug) {
  const U = await loadU();
  const r = (U.readings || []).find((x) => x.slug === slug);
  if (!r) return screenReadings();
  const [k] = READ_KIND[r.kind] || READ_KIND.reading, names = subjectNames(U);
  frame({ title: r.title, small: true, sub: `${k}${r.published ? " · " + String(r.published).slice(0, 10) : ""}`, back: "#readings", tab: "und" });
  view(`<div class="empty">Opening…</div>`);
  const t = await fileText(`data/${r.kind === "investigation" ? "investigations" : "readings"}/${slug}.md`);
  const chips = r.bears_on.map((x) => names[x] ? `<a class="chip" href="#subject/${x.replace("/", ".")}">${esc(names[x][1].name)}</a>` : "").join("");
  view(`${r.kind === "investigation" ? "" : `<p class="muted" style="margin:4px 6px">${esc(r.authors)}${r.link ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">Original ›</a>` : ""}</p>`}
    ${t ? `<div class="card md">${md(stripFront(t))}</div>` : `<div class="empty">The text could not be opened.</div>`}
    ${chips ? sect("Bears on") + `<div class="wrap">${chips}</div>` : ""}
    ${askLink(`Drawing on "${r.title}": `, "Consult on this")}`);
}

Object.assign(EXTRA_ROUTES, { understanding: () => exploreHome(), body: (arg, q) => exploreBody(arg, q), area: (arg, q) => exploreArea(arg, q), subject: (arg, q) => exploreSubject(arg, q),
  readings: (arg, q) => screenReadings(arg, q), reading: (arg) => screenReading(decodeURIComponent(arg || "")) });
