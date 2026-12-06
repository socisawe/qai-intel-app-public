/* Understanding: the seven bodies of expertise, research assets, sources and experts, and the research agenda.
   Loaded after features.js and before app.js; uses their helpers ($, esc, gh, S, frame, view, segs, toast, ...).
   Everything shown here comes from data/understanding/index.json, which the backend rebuilds from the
   findings ledger, the thread models and two small hand-kept files. This file stores nothing. */
"use strict";

const TRUST = { verified: ["Confirmed by you", "green"], corroborated: ["Two sources agree", "green"], "one-source": ["One source, quote checked", "amber"],
                unchecked: ["One source, quote not checked", "grey"], inferred: ["The app's own inference", "purple"], yours: ["Your working idea", "gold"],
                contested: ["Contested", "red"], retracted: ["Withdrawn", "grey"] };
const KIND = { fact: "Fact", measurement: "Measurement", mechanism: "Mechanism", relationship: "Relationship", condition: "Condition",
               interpretation: "Interpretation", forecast: "Forecast", counterargument: "Objection", hypothesis: "Working idea", method: "Method" };
const GROUPS = [["evidence", "Evidence", "Facts and measurements, each with its source."], ["how", "How it works", "Mechanisms, relationships and the conditions under which claims are true."],
                ["views", "Expert views and forecasts", "Interpretation by named people and sources. Not the same thing as evidence."],
                ["objections", "Objections and disputes", "Arguments against, kept as disagreements."], ["ideas", "Working ideas", "Hypotheses not yet tested against sources."],
                ["methods", "Methods", "Ways of finding things out that later research can reuse."]];
const ACCESS = { daily: ["Read daily", "green"], dropbox: ["Collected by a session", "amber"], search: ["Found by weekly search", "blue"], manual: ["Only what you save", "amber"],
                 titles: ["Titles only", "amber"], paid: ["Mostly paywalled", "red"], blocked: ["Not reachable", "red"] };

async function loadU(force) {
  if (!force && S.und && Date.now() - S.undAt < 600000) return S.und;
  const d = await fileJSON("data/understanding/index.json");
  if (!d) throw new Error("The Understanding index is not built yet. It appears after the next scheduled run.");
  S.und = d; S.undAt = Date.now();
  return d;
}
const enc = encodeURIComponent;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const askLink = (text, label = "Consult on this") => `<a class="btn light" href="#ask?about=${enc(text)}">${esc(label)}</a>`;
const sect = (title, note = "") => `<div class="sect">${esc(title)}</div>${note ? `<p class="muted sectnote">${esc(note)}</p>` : ""}`;

// one finding as a tappable row
function fRow(U, id, o = {}) {
  const f = U.findings[id];
  if (!f) return `<div class="frow"><span class="muted">${esc(id)} is no longer in memory.</span></div>`;
  const [label, color] = TRUST[f.tc] || [f.tc, "grey"];
  const who = f.a && !/^owner/i.test(f.a) ? f.a : f.src || "";
  return `<a class="frow${f.st === "retracted" ? " gone" : ""}" href="#f/${id}"><span class="fs">${esc(o.clip && f.s.length > o.clip ? f.s.slice(0, o.clip) + "…" : f.s)}</span>
    <span class="fm"><span class="pill ${color}">${esc(label)}</span>${f.sel ? "★ " : ""}${esc(KIND[f.k] || f.k)}${who ? " · " + esc(who.length > 44 ? who.slice(0, 42) + "…" : who) : ""}${f.d ? " · " + esc(f.d.slice(0, 7)) : ""}</span></a>`;
}
const fList = (U, ids, o) => ids.map((i) => fRow(U, i, o)).join("");
const more = (U, ids, n, o) => fList(U, ids.slice(0, n), o) + (ids.length > n ? `<details><summary class="muted">Show ${ids.length - n} more</summary>${fList(U, ids.slice(n), o)}</details>` : "");

// ---------- home ----------
async function screenUnderstanding() {
  frame({ title: "Understanding", sub: "What the app holds, organised by what it is for", tab: "und" });
  await loadAll();
  const U = await loadU();
  const live = Object.values(U.findings).filter((f) => f.st !== "retracted").length;
  const waiting = U.sources.reduce((n, s) => n + (s.waiting || 0), 0);
  let h = `<p class="muted" style="margin:0 4px 12px">${live} findings from ${U.sources.filter((s) => s.ids.length).length} curated sources and ${U.experts.length} named people, as of ${ago(U.generated_at)}.</p>`;
  h += sect("Bodies of expertise");
  h += U.bodies.map((b) => `<a class="card" href="#body/${b.id}"><h2>${esc(b.name)}</h2><p class="muted" style="font-size:14px">${esc(b.asks)}</p>
    <p class="meta">${plural(b.count, "finding")} · ${plural(b.subjects.length, "subject")} · ${plural(b.understanding.length, "synthesis point")}</p></a>`).join("");
  h += sect("By technology", "The same material, cut the other way.");
  h += `<div class="wrap">${U.technologies.filter((t) => t.n).map((t) => `<a class="chip" href="#tech/${t.id}">${esc(t.name)} <b>${t.n}</b></a>`).join("")}</div>`;
  h += sect("Data and models", "Working instruments built from earlier research. You can explore them; the model can use them.");
  h += U.assets.slice(0, 3).map(assetCard).join("") + `<a class="card link" href="#assets">All ${U.assets.length} assets ›</a>`;
  h += sect("Living assessments");
  h += `<a class="card link" href="#threads">${(S.threads || []).length} thread models, each with its assumptions and dated expectations ›</a>`;
  h += sect("Sources and experts");
  h += `<a class="card link" href="#people">${U.sources.length} curated sources · ${U.experts.length} named people${waiting ? ` · ${waiting} posts collected and waiting` : ""} ›</a>`;
  view(h);
}
const assetCard = (a) => `<a class="card" href="#asset/${a.id}"><h2>${esc(a.name)}</h2><p class="muted" style="font-size:14px">${esc(a.purpose)}</p>
  <p class="meta">${plural(a.rows, "entry").replace("entrys", "entries")} · rests on ${plural(a.refs, "finding")}${a.inbox_total ? ` · ${a.inbox_total} new to work in` : ""}</p></a>`;

// ---------- one body ----------
async function screenBody(id, query) {
  await loadAll();
  const U = await loadU();
  const b = U.bodies.find((x) => x.id === id);
  if (!b) return screenUnderstanding();
  const tech = new URLSearchParams(query || "").get("t") || "";
  const keep = (i) => !tech || ((U.findings[i] || {}).tech || []).includes(tech);
  frame({ title: b.name, small: true, sub: b.asks, back: "#understanding", tab: "und" });
  const all = [...new Set(b.subjects.flatMap((s) => s.ids).concat(b.unsorted))];
  const techs = U.technologies.map((t) => [t, all.filter((i) => ((U.findings[i] || {}).tech || []).includes(t.id)).length]).filter(([, n]) => n);
  let h = `<div class="wrap"><a class="chip${tech ? "" : " on"}" href="#body/${b.id}">All <b>${all.length}</b></a>${techs.map(([t, n]) => `<a class="chip${tech === t.id ? " on" : ""}" href="#body/${b.id}?t=${t.id}">${esc(t.name)} <b>${n}</b></a>`).join("")}</div>`;

  h += sect("Subjects");
  h += `<div class="card list">` + b.subjects.map((s) => { const n = s.ids.filter(keep).length;
    return `<a class="lrow" href="#subject/${b.id}.${s.id}${tech ? "?t=" + tech : ""}"><span><b>${esc(s.name)}</b><br><span class="muted">${esc(s.frame)}</span></span><span class="pill ${n ? "blue" : "grey"}">${n || "none yet"}</span></a>`; }).join("") +
    (b.unsorted.filter(keep).length ? `<a class="lrow" href="#subject/${b.id}._"><span><b>Not yet sorted</b></span><span class="pill grey">${b.unsorted.filter(keep).length}</span></a>` : "") + `</div>`;
  if (b.understanding.length && !tech) {
    h += sect("Understanding so far", "The app's own synthesis of what it holds. Each point names what it rests on, and is marked if that changes.");
    h += b.understanding.map((p) => `<div class="card"><p>${esc(p.text)}</p>
      ${p.weak ? `<p><span class="pill red">Rests partly on a contested or withdrawn finding</span></p>` : ""}
      ${p.refs.length ? `<details><summary class="muted">Rests on ${plural(p.refs.length, "finding")}</summary>${fList(U, p.refs, { clip: 170 })}</details>`
        : `<p class="muted">From the <a href="#thread/${p.thread}">thread ${p.thread} model</a>. Not yet a stored finding.</p>`}</div>`).join("");
  }
  const ins = b.insights.filter(keep);
  if (ins.length) h += sect("Notable insights", "Picked out because they change how the rest should be read.") + `<div class="card">${fList(U, ins, { clip: 220 })}</div>`;
  const ms = (S.threads || []).filter((m) => b.threads.includes(m.id));
  if (ms.length && !tech) h += sect("Living assessments", "Standing questions the app keeps a current position on.") + `<div class="card list">${ms.map((m) =>
    `<a class="lrow" href="#thread/${m.id}"><span><span class="muted">Thread ${m.id}</span><br>${esc(m.question)}</span><span class="muted">›</span></a>`).join("")}</div>`;
  const as = U.assets.filter((a) => b.assets.includes(a.id));
  if (as.length && !tech) h += sect("Data and models") + as.map(assetCard).join("");
  if (b.experts.length && !tech) h += sect("People and sources behind this") + `<div class="wrap">${b.experts.map(([n, c]) => `<a class="chip" href="#expert/${enc(n)}">${esc(n)} <b>${c}</b></a>`).join("")}</div>
    <p class="muted" style="margin:8px 4px">Sources: ${b.sources.map(([n, c]) => `${esc(n)} (${c})`).join(", ")}</p>`;
  if (!tech) {
    const qs = ((S.status || {}).questions || []).filter((q) => b.questions.includes(q.id));
    h += sect("Open questions");
    h += `<div class="card">` + qs.map((q) => `<p class="q"><span class="muted">${esc(q.id)}</span> ${esc(q.plain || q.text)}</p>`).join("") +
      b.open.map((q) => `<p class="q"><span class="pill grey">suggested by the app</span>${esc(q)} <a href="#ask?about=${enc(q)}">Ask ›</a></p>`).join("") +
      `<a class="btn light" href="#questions">All questions</a></div>`;
    if (b.background) h += `<details class="card"><summary><b>General background</b> <span class="pill grey">general knowledge</span></summary><p style="margin-top:8px">${esc(b.background)}</p>
      <p class="muted" style="margin-top:6px">This paragraph is general knowledge of the kind any capable model has. It is here for orientation and is not drawn from what the app holds.</p></details>`;
    h += askLink(`Within ${b.name}: `, "Consult on this body");
  }
  view(h);
}

async function screenSubject(arg, query) {
  const U = await loadU();
  const [bid, sid] = String(arg || "").split(".");
  const b = U.bodies.find((x) => x.id === bid);
  if (!b) return screenUnderstanding();
  const s = sid === "_" ? { name: "Not yet sorted", frame: "Findings in this body that match no subject yet.", ids: b.unsorted } : b.subjects.find((x) => x.id === sid);
  if (!s) return screenBody(bid);
  const tech = new URLSearchParams(query || "").get("t") || "";
  const ids = s.ids.filter((i) => !tech || ((U.findings[i] || {}).tech || []).includes(tech));
  frame({ title: s.name, small: true, sub: `${b.name} · ${plural(ids.length, "finding")}${tech ? " · " + (U.technologies.find((t) => t.id === tech) || {}).name : ""}`, back: `#body/${bid}${tech ? "?t=" + tech : ""}`, tab: "und" });
  let h = `<p class="muted" style="margin:0 4px 12px">${esc(s.frame)}</p>`;
  if (!ids.length) h += `<div class="empty">Nothing held on this yet. It fills as sources are read.</div>`;
  for (const [g, label, note] of GROUPS) {
    const mine = ids.filter((i) => U.findings[i] && U.findings[i].g === g);
    if (mine.length) h += sect(`${label} (${mine.length})`, note) + `<div class="card">${more(U, mine, 12)}</div>`;
  }
  h += askLink(`On ${s.name.toLowerCase()} (${b.name}): `, "Consult on this subject");
  view(h);
}

async function screenTech(id) {
  const U = await loadU();
  const t = U.technologies.find((x) => x.id === id);
  if (!t) return screenUnderstanding();
  frame({ title: t.name, small: true, sub: `${t.n} findings across the seven bodies`, back: "#understanding", tab: "und" });
  const has = (i) => ((U.findings[i] || {}).tech || []).includes(id);
  view(U.bodies.map((b) => { const n = new Set(b.subjects.flatMap((s) => s.ids).concat(b.unsorted).filter(has)).size;
    const top = b.subjects.map((s) => [s.name, s.ids.filter(has).length]).filter(([, c]) => c).sort((x, y) => y[1] - x[1]).slice(0, 3);
    return n ? `<a class="card" href="#body/${b.id}?t=${id}"><div class="row"><h2 style="margin:0">${esc(b.name)}</h2><span class="pill blue">${n}</span></div>
      <p class="muted" style="margin-top:6px">${top.map(([nm, c]) => `${esc(nm)} (${c})`).join(" · ")}</p></a>` : ""; }).join(""));
}

// ---------- one finding ----------
async function screenFinding(id) {
  const U = await loadU();
  const f = U.findings[id];
  if (!f) { frame({ title: "Finding", back: "#understanding", tab: "und" }); return view(`<div class="empty">${esc(id)} is no longer in memory.</div>`); }
  frame({ title: KIND[f.k] || "Finding", small: true, sub: `${f.d || ""} · ${id}`, back: "#understanding", tab: "und" });
  const [label, color] = TRUST[f.tc] || [f.tc, "grey"];
  const where = U.bodies.flatMap((b) => b.subjects.filter((s) => s.ids.includes(id)).map((s) => `<a class="chip" href="#subject/${b.id}.${s.id}">${esc(b.name)}: ${esc(s.name)}</a>`));
  const used = U.assets.filter((a) => a.sections.some((s) => s.rows.some((r) => (r.refs || []).includes(id)))).map((a) => `<a class="chip" href="#asset/${a.id}">${esc(a.name)}</a>`);
  const q = f.q;
  let h = `<div class="card${f.st === "retracted" ? " gone" : ""}"><p style="font-size:16.5px">${esc(f.s)}</p><p style="margin-top:8px"><span class="pill ${color}">${esc(label)}</span></p>
    ${f.why ? `<p class="muted">Note: ${esc(f.why)}</p>` : ""}
    ${f.c ? `<p class="muted" style="margin-top:6px"><b>Holds when.</b> ${esc(f.c)}</p>` : ""}
    ${f.a ? `<p class="muted" style="margin-top:6px">From: ${esc(f.a)}</p>` : ""}
    ${q && q.value != null ? `<p class="muted" style="margin-top:6px">Figure: ${esc(q.name || "")} = ${esc(q.value)}${q.low != null ? ` (${esc(q.low)} to ${esc(q.high)})` : ""} ${esc(q.unit || "")}</p>` : ""}</div>`;
  if ((f.ev || []).length) h += sect("Evidence") + `<div class="card">` + f.ev.map((e) => `<p class="quote">“${esc(e.q)}”<br><a href="${esc(e.link)}" target="_blank" rel="noopener">${esc(e.src || "source")}</a>
    · ${e.x ? "contradicts" : "supports"} · ${e.ok ? "✓ quote found in the source" : "quote not checked"}</p>`).join("") + `</div>`;
  else h += `<p class="muted" style="margin:0 4px 12px">No outside source. ${f.tc === "yours" ? "This is your own working idea." : "This is the app's own inference."}</p>`;
  const pick = f.sel && (U.picks || []).find((p) => p.slug === f.sel);
  if (pick) h += `<a class="card link" href="#lib/${enc(pick.slug)}"><span class="kicker">★ From a report you chose</span><br>${esc(pick.title)}</a>`;
  if (where.length) h += sect("Where it sits") + `<div class="wrap">${where.join("")}</div>`;
  if (used.length) h += sect("Used by") + `<div class="wrap">${used.join("")}</div>`;
  h += `<div style="margin-top:12px">${f.st === "verified" || f.st === "retracted" ? "" : `<button class="btn light" data-act="finding" data-c="verify ${id}">✓ I confirm this</button>`}
    ${f.st === "contested" || f.st === "retracted" ? "" : `<button class="btn light" data-act="finding" data-c="contest ${id}">Doubtful</button>`}
    ${f.st === "retracted" ? "" : `<button class="btn light" data-act="finding" data-c="retract ${id}">Remove</button>`}
    ${askLink(`About this finding (${id}): "${f.s.slice(0, 140)}" `, "Consult on this")}</div>`;
  view(h);
  $("#back a").addEventListener("click", (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });
}

// ---------- assets ----------
async function screenAssets() {
  const U = await loadU();
  frame({ title: "Data and models", sub: "Working instruments built from earlier research", back: "#understanding", tab: "und" });
  view(`<p class="muted" style="margin:0 4px 12px">Each entry names the stored findings it rests on. If a finding is corrected or withdrawn, the entry shows it. The model is offered the relevant entries when it answers or researches, as material it may use, check or set aside.</p>` + U.assets.map(assetCard).join(""));
}

function rowCard(U, a, r) {
  const f0 = !r.title && (r.refs || []).length ? U.findings[r.refs[0]] : null;
  if (f0 && r.refs.length === 1 && !r.note) return fRow(U, r.refs[0]);
  let h = `<div class="arow"><div class="at">${esc(r.title || (f0 ? f0.s : ""))}</div>`;
  for (const fld of a.fields || []) { const v = r[fld.key]; if (v == null || v === "") continue;
    const coded = ((a.legend || {})[fld.key] || {})[v];
    h += coded ? `<p><span class="lbl">${esc(fld.label)}</span> <span class="pill ${/No |Not held|Contested|backfired|no checkable/i.test(coded) ? "amber" : "blue"}">${esc(coded)}</span></p>` : `<p><span class="lbl">${esc(fld.label)}</span> ${esc(v)}</p>`; }
  const meta = [r.by && `by ${r.by}`, r.chance && `chance ${r.chance}`, r.state && !["held", "none", "rated"].includes(r.state) && r.state, r.rating && `your rating: ${r.rating}`].filter(Boolean).join(" · ");
  if (meta) h += `<p class="muted">${esc(meta)}</p>`;
  if (r.state === "none") h += `<p><span class="pill grey">Nothing held yet</span></p>`;
  if (r.note) h += `<p class="muted">${esc(r.note)}</p>`;
  if (r.weak) h += `<p><span class="pill red">Rests partly on a contested or withdrawn finding</span></p>`;
  const refs = (r.refs || []).slice(f0 ? 1 : 0);
  if (refs.length) h += `<details><summary class="muted">Rests on ${plural(r.refs.length, "finding")}</summary>${fList(U, r.refs, { clip: 170 })}</details>`;
  else if (r.thread && !f0) h += `<p class="muted">From the <a href="#thread/${r.thread}">thread ${r.thread} model</a>${(r.refs || []).length ? "" : "; not yet a stored finding"}.</p>`;
  return h + `</div>`;
}

async function screenAsset(id) {
  const U = await loadU();
  const a = U.assets.find((x) => x.id === id);
  if (!a) return screenAssets();
  frame({ title: a.name, small: true, sub: `${a.rows} entries · rests on ${a.refs} findings`, back: "#assets", tab: "und" });
  let h = `<div class="card"><p>${esc(a.purpose)}</p>${a.how ? `<details style="margin-top:6px"><summary class="muted">How to read this</summary><p class="muted" style="margin-top:6px">${esc(a.how)}</p></details>` : ""}</div>`;
  if (a.chart) h += `<div class="card" id="chart"></div>`;
  if (a.calculator) h += `<div class="card" id="calc"></div>`;
  a.sections.forEach((s, ix) => {
    const body = (s.note ? `<p class="muted sectnote">${esc(s.note)}</p>` : "") + `<div class="card">${s.rows.map((r) => rowCard(U, a, r)).join("")}</div>`;
    h += s.rows.length > 9 && ix > 0 ? `<details class="fold"><summary class="sect">${esc(s.name)} (${s.rows.length})</summary>${body}</details>` : `<div class="sect">${esc(s.name)}${s.rows.length > 3 ? ` (${s.rows.length})` : ""}</div>${body}`;
  });
  if ((a.gaps || []).length) h += sect("Known gaps", "What this asset does not yet hold. As important as what it does.") + `<div class="card"><ul class="gaps">${a.gaps.map((g) => `<li>${esc(g)}</li>`).join("")}</ul></div>`;
  if (a.inbox_total) h += `<details class="fold"><summary class="sect">New material not yet worked in (${a.inbox_total})</summary><p class="muted sectnote">Stored findings on this subject that no entry uses yet. The model sees them anyway; they wait here until the asset is next revised.</p><div class="card">${fList(U, a.inbox, { clip: 200 })}</div></details>`;
  h += `<div class="card"><div class="kicker">Where this stands</div><p class="muted">${esc(a.stage)}</p>${a.next ? `<p style="margin-top:8px"><b>What would make it more capable.</b> ${esc(a.next)}</p>` : ""}</div>`;
  h += askLink(`Using the ${a.name}: `, "Consult using this asset");
  view(h);
  if (a.calculator) drawCalc(a.calculator, U);
  if (a.chart) drawChart(a, U);
}

// Exposure arithmetic: plain subtraction on values the reader chooses. No model, no hidden assumptions.
function drawCalc(c, U) {
  const el = $("#calc"), v = Object.fromEntries(c.inputs.map((i) => [i.key, i.value]));
  const paint = () => {
    const gap = v.shelf + v.migrate - v.arrive;
    $("#calcout").innerHTML = gap > 0 ? `<span class="pill red">Exposed</span> On these values, secrets would still matter for about <b>${gap}</b> year${gap === 1 ? "" : "s"} after a machine could read them.`
      : `<span class="pill green">Covered</span> On these values, the last secrets protected the old way stop mattering ${gap === 0 ? "just as" : `about <b>${-gap}</b> year${gap === -1 ? "" : "s"} before`} a machine could read them.`;
    c.inputs.forEach((i) => { $(`#cv-${i.key}`).textContent = v[i.key]; });
  };
  el.innerHTML = `<div class="kicker">${esc(c.title)}</div><p class="muted">${esc(c.explain)}</p>` + c.inputs.map((i) =>
    `<div class="slider"><div class="row"><span>${esc(i.label)}</span><b id="cv-${i.key}"></b></div><input type="range" id="ci-${i.key}" min="${i.min}" max="${i.max}" value="${i.value}">
     <p class="muted">${esc(i.held)} ${(i.refs || []).map((r) => `<a href="#f/F-${r}">source</a>`).join(" ")}</p></div>`).join("") + `<p id="calcout" style="margin-top:10px"></p>`;
  c.inputs.forEach((i) => $(`#ci-${i.key}`).addEventListener("input", (e) => { v[i.key] = +e.target.value; paint(); }));
  paint();
}

// Published estimates over time, on a logarithmic scale. Two series, told apart by colour and by shape,
// each point labelled; tapping a point shows its entry. The entries below the chart are its table.
function drawChart(a, U) {
  const pts = a.sections.flatMap((s) => s.rows).filter((r) => r.n && r.year);
  if (!pts.length) return;
  const W = 340, H = 250, L = 46, Rm = 14, T = 12, B = 30, x0 = 2019, x1 = 2027, y0 = 2, y1 = 8;
  const X = (y) => L + (W - L - Rm) * (y - x0) / (x1 - x0), Y = (n) => T + (H - T - B) * (1 - (Math.log10(n) - y0) / (y1 - y0));
  const series = [...new Set(pts.map((p) => p.target))], col = ["#257de0", "#f47230"];
  const short = (n) => n >= 1e6 ? `${n / 1e6}M` : `${Math.round(n / 1e3)}k`;
  let g = "";
  for (let e = y0; e <= y1; e++) g += `<line x1="${L}" x2="${W - Rm}" y1="${Y(10 ** e)}" y2="${Y(10 ** e)}" stroke="#ececf0"/><text x="${L - 6}" y="${Y(10 ** e) + 4}" text-anchor="end" font-size="10.5" fill="#8e8e93">${e >= 6 ? `${10 ** (e - 6)}M` : e >= 3 ? `${10 ** (e - 3)}k` : 10 ** e}</text>`;
  for (let yr = x0; yr <= x1; yr += 2) g += `<text x="${X(yr)}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="#8e8e93">${yr}</text>`;
  const b = a.chart.band;
  if (b) g += `<rect x="${L}" width="${W - L - Rm}" y="${Y(b.hi)}" height="${Y(b.lo) - Y(b.hi)}" fill="#ececf0"/><text x="${L + 6}" y="${Y(b.hi) + 13}" font-size="10.5" fill="#55555c">${esc(b.label)}</text>`;
  pts.forEach((p, i) => { const c = col[series.indexOf(p.target)] || "#55555c", x = X(p.year), y = Y(p.n), sq = series.indexOf(p.target) === 1;
    const left = p.year > 2024 && p.year < 2026;
    g += `<g class="pt" data-i="${i}">${sq ? `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" rx="2" fill="${c}" stroke="#fff" stroke-width="2"/>` : `<circle cx="${x}" cy="${y}" r="5.5" fill="${c}" stroke="#fff" stroke-width="2"/>`}
      <circle cx="${x}" cy="${y}" r="16" fill="transparent"/><text x="${left ? x - 9 : x + 9}" y="${y + 4}" text-anchor="${left ? "end" : "start"}" font-size="11" fill="#1c1c1e">${short(p.n)}</text></g>`; });
  $("#chart").innerHTML = `<div class="kicker">${esc(a.chart.title)}</div><p class="muted">${esc(a.chart.note)}</p>
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(a.chart.title)}">${g}</svg>
    <p class="legend">${series.map((s, i) => `<span><i class="${i ? "sq" : "ci"}" style="background:${col[i]}"></i>${esc(s)}</span>`).join("")}</p><p class="muted" id="chartout">Tap a point for its entry.</p>`;
  $("#chart").addEventListener("click", (e) => { const el = e.target.closest(".pt"); if (!el) return; const p = pts[+el.dataset.i];
    $("#chartout").innerHTML = `<b>${esc(p.title)}</b> · ${esc(p.target)} · ${esc(p.qubits)}${p.runtime ? ` · ${esc(p.runtime)}` : ""}${p.assumes ? `<br>Assumes: ${esc(p.assumes)}` : ""}`; });
}

// ---------- sources and experts ----------
const HOW = { you: "set by you", address: "matched by its web address", text: "suggested from the text, not confirmed", "": "not known" };
const pickPills = (p) => (p.text ? (p.read ? `<span class="pill green">Read closely</span>` : `<span class="pill amber">Not yet read closely</span>`) : `<span class="pill red">Link only, no text</span>`) +
  (p.ids.length ? `<span class="pill blue">${plural(p.ids.length, "finding")}</span>` : "");
const pickRow = (p, o = {}) => `<a class="lrow" href="#lib/${enc(p.slug)}"><span><b>${esc(p.title)}</b><br>${(o.noSource ? p.author : true) ? `<span class="muted">${esc([o.noSource ? "" : p.source || "Source not known", p.author].filter(Boolean).join(" · "))}</span><br>` : ""}${pickPills(p)}</span><span class="muted">›</span></a>`;

async function screenPeople(query) {
  const U = await loadU();
  const v = new URLSearchParams(query || "").get("v");
  const tabSel = v === "experts" ? "experts" : v === "picks" ? "picks" : "sources";
  const picks = U.picks || [];
  frame({ title: "Sources and experts", sub: "Who the app learns from, and how well it can reach them", back: "#understanding", tab: "und" });
  let h = segs([["#people", "Sources"], ["#people?v=experts", "Experts"], ["#people?v=picks", `★ Your picks`]], tabSel === "sources" ? "#people" : `#people?v=${tabSel}`);
  if (tabSel === "experts") {
    h += `<p class="muted" style="margin:0 4px 12px">Everyone a stored finding is attributed to, and everyone who wrote a report you chose. Tap a name for what they have contributed.</p><div class="card list">` +
      U.experts.map((e) => `<a class="lrow" href="#expert/${enc(e.name)}"><span><b>${esc(e.name)}</b>${e.via.length || e.picks ? `<br><span class="muted">${esc([e.via.length ? "via " + e.via.join(", ") : "", e.picks ? `★ ${plural(e.picks.length, "report")} chosen by you` : ""].filter(Boolean).join(" · "))}</span>` : ""}</span><span class="pill blue">${e.ids.length}</span></a>`).join("") + `</div>`;
    return view(h);
  }
  if (tabSel === "picks") {
    h += `<p class="muted" style="margin:0 4px 12px">Reports and posts you saved by hand. Your choosing them is kept as a signal: they are read closely before anything collected automatically, they count under their source and author, and findings drawn from them carry a ★.</p>`;
    const noText = picks.filter((p) => !p.text), unsure = picks.filter((p) => p.how !== "you" && p.how !== "address");
    if (noText.length) h += `<div class="card alert"><div class="kicker">Held as a link only (${noText.length})</div><p class="muted">The site refused the app, so the article itself is not held and cannot be searched or read closely. Open one to paste its text.</p></div><div class="card list">${noText.map((p) => pickRow(p)).join("")}</div>`;
    const cut = picks.filter((p) => p.cut);
    if (cut.length) h += `<div class="card alert"><div class="kicker">Cut short when saved (${cut.length})</div><p class="muted">Only the first 60,000 characters of ${cut.length === 1 ? "this long report is" : "these long reports are"} held: ${esc(cut.map((p) => p.title.replace(/ \(EN\)$/, "")).join("; "))}. Fetching the rest costs nothing.</p><button class="btn" data-act="lib-refetch">Fetch the rest</button></div>`;
    if (unsure.length) h += sect(`Source to confirm (${unsure.length})`, "Not from a site on your source list. The source shown was read from the text. Open one to correct it.") + `<div class="card list">${unsure.map((p) => pickRow(p)).join("")}</div>`;
    const groups = {};
    picks.filter((p) => p.text && (p.how === "you" || p.how === "address")).forEach((p) => (groups[p.source] = groups[p.source] || []).push(p));
    for (const g of Object.keys(groups).sort()) h += sect(`${g} (${groups[g].length})`) + `<div class="card list">${groups[g].map((p) => pickRow(p, { noSource: true })).join("")}</div>`;
    if (!picks.length) h += `<div class="empty">Nothing saved by hand yet.</div>`;
    h += `<a class="btn light" href="#saved">Save another report</a>`;
    return view(h);
  }
  const trouble = U.sources.filter((s) => !["daily", "search"].includes(s.access));
  if (trouble.length) h += `<div class="card alert"><div class="kicker">Access needing attention (${trouble.length})</div>${trouble.map((s) => `<p class="q"><b>${esc(s.name)}</b> <span class="pill ${ACCESS[s.access][1]}">${ACCESS[s.access][0]}</span><br><span class="muted">${esc(s.note)}</span></p>`).join("")}</div>`;
  for (const [t, label] of [["favorite", "★ Favorites"], ["second", "☆ Second favorites"]]) {
    h += sect(label) + `<div class="card list">` + U.sources.filter((s) => s.tier === t).map((s) => { const [al, ac] = ACCESS[s.access] || [s.access, "grey"];
      const bits = [s.ids.length ? `${s.ids.length} findings in memory` : "nothing in memory yet", s.chosen ? `${s.chosen} chosen by you` : "", s.linkonly ? `${s.linkonly} held as a link only` : "",
        s.unread ? `${s.unread} stored texts not read closely` : "", s.waiting ? `${s.waiting} posts waiting` : ""].filter(Boolean);
      return `<a class="lrow" href="#source/${enc(s.name)}"><span><b>${esc(s.name)}</b> <span class="pill ${ac}">${al}</span><br><span class="muted">${bits.join(" · ")}</span></span><span class="muted">›</span></a>`; }).join("") + `</div>`;
  }
  h += `<a class="btn light" href="#sources">Add, promote or remove sources</a>`;
  view(h);
}

async function screenSource(name) {
  const U = await loadU();
  const s = U.sources.find((x) => x.name === decodeURIComponent(name || ""));
  if (!s) return screenPeople();
  const [al, ac] = ACCESS[s.access] || [s.access, "grey"];
  frame({ title: s.name, small: true, sub: s.tier === "favorite" ? "★ Favorite" : "☆ Second favorite", back: "#people", tab: "und" });
  const byBody = U.bodies.map((b) => [b, new Set(b.subjects.flatMap((x) => x.ids).concat(b.unsorted).filter((i) => s.ids.includes(i))).size]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
  let h = `<div class="card"><p><span class="pill ${ac}">${al}</span></p>${s.note ? `<p class="muted" style="margin-top:6px">${esc(s.note)}</p>` : ""}
    <div class="stats"><div><b>${s.held}</b><span>articles held</span></div><div><b>${s.texts}</b><span>full texts stored</span></div><div><b>${s.unread}</b><span>of those not read closely</span></div><div><b>${s.ids.length}</b><span>findings in memory</span></div></div>
    <p class="muted" style="margin-top:8px">${s.scanned} collected automatically${s.chosen ? ` · ★ ${s.chosen} chosen by you` : ""}${s.scanned + s.chosen > s.held ? ` · ${s.scanned + s.chosen - s.held} arrived both ways and count once` : ""}</p>
    ${s.linkonly ? `<p style="margin-top:8px"><span class="pill red">${s.linkonly} held as a link only</span>You saved ${s.linkonly === 1 ? "it" : "them"}, but the site refused the app, so the text is not held. Open ${s.linkonly === 1 ? "it" : "one"} below to paste its text.</p>` : ""}
    ${s.waiting ? `<p style="margin-top:8px"><span class="pill amber">${s.waiting} posts collected and waiting</span>${s.waiting_text} with full text. Filing them costs a few cents of scoring and starts only when you say.</p>` : ""}
    ${s.paid ? `<p class="muted" style="margin-top:6px">${s.paid} posts are for paying subscribers only and cannot be read.</p>` : ""}
    ${s.last ? `<p class="muted" style="margin-top:6px">Most recent item: ${esc(s.last)}</p>` : ""}</div>`;
  const mine = (U.picks || []).filter((p) => s.picks.includes(p.slug));
  if (mine.length) h += sect(`★ Chosen by you (${mine.length})`) + `<div class="card list">${mine.map((p) => pickRow(p, { noSource: true })).join("")}</div>`;
  if (s.people.length) h += sect("People heard through this source") + `<div class="wrap">${s.people.map(([n, c]) => `<a class="chip" href="#expert/${enc(n)}">${esc(n)} <b>${c}</b></a>`).join("")}</div>`;
  if (byBody.length) h += sect("Where its contribution sits") + `<div class="wrap">${byBody.map(([b, n]) => `<a class="chip" href="#body/${b.id}">${esc(b.name)} <b>${n}</b></a>`).join("")}</div>`;
  h += sect(`What it has contributed (${s.ids.length})`) + (s.ids.length ? `<div class="card">${more(U, s.ids, 12, { clip: 220 })}</div>` : `<div class="empty">Nothing from this source has been read closely yet.</div>`);
  h += askLink(`Drawing on ${s.name}: `, "Consult with this source in view");
  view(h);
}

async function screenExpert(name) {
  const U = await loadU();
  const e = U.experts.find((x) => x.name === decodeURIComponent(name || ""));
  if (!e) return screenPeople("v=experts");
  frame({ title: e.name, small: true, sub: `${plural(e.ids.length, "finding")}${e.via.length ? " · via " + e.via.join(", ") : ""}`, back: "#people?v=experts", tab: "und" });
  const wrote = (U.picks || []).filter((p) => (e.picks || []).includes(p.slug));
  const byBody = U.bodies.map((b) => [b, new Set(b.subjects.flatMap((x) => x.ids).concat(b.unsorted).filter((i) => e.ids.includes(i))).size]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
  let h = `<div class="wrap">${byBody.map(([b, n]) => `<a class="chip" href="#body/${b.id}">${esc(b.name)} <b>${n}</b></a>`).join("")}</div>`;
  for (const [g, label] of GROUPS) { const mine = e.ids.filter((i) => U.findings[i] && U.findings[i].g === g);
    if (mine.length) h += sect(`${label} (${mine.length})`) + `<div class="card">${more(U, mine, 10)}</div>`; }
  if (wrote.length) h += sect(`★ Reports you chose by this author (${wrote.length})`, e.ids.length ? "" : "Nothing in memory is credited to this name yet. Findings drawn from these reports are listed on each report's page.") + `<div class="card list">${wrote.map((p) => pickRow(p)).join("")}</div>`;
  const unread = U.sources.filter((s) => e.via.includes(s.name) && (s.unread || s.waiting));
  if (unread.length) h += `<div class="card"><div class="kicker">Not yet read</div>${unread.map((s) => `<p class="muted">${esc(s.name)}: ${[s.unread ? `${s.unread} stored texts not read closely` : "", s.waiting ? `${s.waiting} posts waiting` : ""].filter(Boolean).join(", ")}</p>`).join("")}</div>`;
  h += askLink(`What would ${e.name} make of `, "Consult with this person's work in view");
  view(h);
}

// ---------- research agenda ----------
async function screenResearch() {
  frame({ title: "Research", sub: "What is open, what is waiting, what each asset needs", tab: "threads" });
  await loadAll();
  const U = await loadU();
  const st = S.status || {}, b = st.budget || {};
  const qs = (st.questions || []).filter((q) => q.status !== "answered").slice(0, 5);
  let h = threadSegs("#research");
  h += `<div class="card"><div class="row"><span class="kicker" style="margin:0">Your research reserve</span><b>${money((b.user_cap || 0) - (b.user_spent || 0))} left</b></div><p class="muted" style="margin-top:4px">Nothing here starts on its own. Research and close reading spend from this reserve only when you start them.</p></div>`;
  const ag = U.agenda || {};
  if ((ag.areas || []).length) {
    h += sect("Expertise to build", ag.note || "");
    h += `<div class="card ag">${ag.areas.map((a) => `<details class="fold"><summary><b>${esc(a.name)}</b> <span class="pill ${a.status === "studied" ? "green" : a.status === "partial" ? "amber" : "grey"}">${a.status === "studied" ? "studied" : a.status === "partial" ? "partly held" : "not yet studied"}</span><br><span class="muted">${esc(a.held || "")}</span></summary>
      ${(a.studies || []).length ? `<div class="wrap" style="margin:8px 0">${a.studies.map((s) => `<a class="chip" href="#${esc(s.href)}">${esc(s.title)}</a>`).join("")}</div>` : ""}
      ${a.limits ? `<p class="muted" style="margin:6px 0">Still thin: ${esc(a.limits)}</p>` : ""}
      ${(a.next || []).map((n) => `<p class="q"><b>${esc(n.title)}</b><br><span class="muted">${esc(n.why || "")}</span></p>`).join("")}</details>`).join("")}</div>`;
  }
  h += sect("Open questions, highest value first");
  h += `<div class="card">${qs.map((q) => `<p class="q"><span class="muted">${esc(q.id)}</span> ${esc(q.plain || q.text)}</p>`).join("") || `<p class="muted">None open.</p>`}<a class="btn light" href="#questions">All questions</a></div>`;
  h += sect("What each asset needs next", "The reading and research that would make each instrument more capable.");
  h += `<div class="card list">${U.assets.filter((a) => a.next).map((a) => `<a class="lrow" href="#asset/${a.id}"><span><b>${esc(a.name)}</b><br><span class="muted">${esc(a.next)}</span></span>${a.inbox_total ? `<span class="pill amber">${a.inbox_total} new</span>` : `<span class="muted">›</span>`}</a>`).join("")}</div>`;
  const wait = U.sources.filter((s) => s.waiting || s.unread).sort((x, y) => (y.waiting + y.unread) - (x.waiting + x.unread));
  h += sect("Collected but not yet read closely", "Material already in hand from your curated sources.");
  h += `<div class="card list">${wait.map((s) => `<a class="lrow" href="#source/${enc(s.name)}"><span><b>${esc(s.name)}</b><br><span class="muted">${[s.waiting ? `${s.waiting} posts waiting to be filed` : "", s.unread ? `${s.unread} stored texts not read closely` : ""].filter(Boolean).join(" · ")}</span></span><span class="muted">›</span></a>`).join("")}</div>`;
  const noText = (U.picks || []).filter((p) => !p.text), pickUnread = (U.picks || []).filter((p) => p.text && !p.read);
  if (noText.length || pickUnread.length) h += sect("Reports you chose") + `<div class="card list">${noText.length ? `<a class="lrow" href="#people?v=picks"><span><b>${plural(noText.length, "report")} held as a link only</b><br><span class="muted">Saved by you, but the site refused the app. The text still has to be added.</span></span><span class="muted">›</span></a>` : ""}${pickUnread.length ? `<a class="lrow" href="#people?v=picks"><span><b>${plural(pickUnread.length, "report")} not yet read closely</b><br><span class="muted">These are read before anything collected automatically.</span></span><span class="muted">›</span></a>` : ""}</div>`;
  h += `<a class="btn light" href="#threads">Assessments</a><a class="btn light" href="#chokepoints">Chokepoints</a><a class="btn light" href="#findings">Memory</a>`;
  view(h);
}

// ---------- a report the owner saved ----------
async function screenPick(slugArg) {
  const slug = decodeURIComponent(slugArg || "");
  frame({ title: "Saved report", small: true, back: "#saved", tab: "briefs" });
  const [t, U] = await Promise.all([fileText(`data/library/${slug}.md`), loadU().catch(() => null)]);
  if (!t) return view(`<div class="empty">Not found. It may still be saving: try again in a minute.</div>`);
  const meta = (t.match(/^---\n([\s\S]*?)\n---/) || [])[1] || "";
  const get = (k) => ((meta.match(new RegExp(`^${k}: (.*)$`, "m")) || [])[1] || "").replace(/^['"]|['"]$/g, "");
  const p = U && (U.picks || []).find((x) => x.slug === slug);
  frame({ title: (p && p.title) || get("title") || "Saved report", sub: `★ chosen by you · saved ${get("saved")}`, small: true, back: "#saved", tab: "briefs" });
  let h = "";
  if (p) {
    const cur = U.sources.map((x) => x.name).sort((a, b) => a.localeCompare(b));
    h += `<div class="card"><div class="kicker">Where this is from</div>
      <p><b>${esc(p.source || "Source not known")}</b> <span class="muted">(${HOW[p.how] || p.how})</span></p>
      <p class="muted" style="margin-top:4px">${p.author ? "By " + esc(p.author) : "Author not recorded"}</p>
      <p style="margin-top:8px">${pickPills(p)}</p>
      ${p.curated ? `<a class="chip" style="margin-top:8px" href="#source/${enc(p.curated)}">See ${esc(p.curated)}</a>` : ""}
      <details class="fold" style="margin-top:10px"><summary>Correct the source or author</summary>
        <label class="lbl">Source</label>
        <select id="attrSrc" class="field"><option value="">Leave as it is</option>${cur.map((n) => `<option${n === p.curated ? " selected" : ""}>${esc(n)}</option>`).join("")}<option value="__auto">Work it out from the web address again</option></select>
        <input type="text" id="attrOther" placeholder="Or type another publisher" style="margin-top:8px">
        <label class="lbl">Author</label>
        <input type="text" id="attrAuthor" value="${esc(p.author)}" placeholder="Names, separated by semicolons">
        <button class="btn" data-act="lib-attr" data-key="${esc(slug)}" data-was="${esc(p.curated)}" data-author="${esc(p.author)}">Save correction</button>
      </details></div>`;
    if (!p.text) h += `<div class="card alert"><div class="kicker">Only the link is held</div>
      <p class="muted">The site refused the app, so the article cannot be searched, read closely or used in research. Open the original, copy the whole article, and paste it here. Nothing is spent.</p>
      <textarea class="field" id="libPaste" rows="6" placeholder="Paste the article's text"></textarea>
      <button class="btn" data-act="lib-text" data-key="${esc(slug)}">Add the text</button></div>`;
    else if (p.from) h += `<p class="muted" style="margin:0 4px 10px">Text ${esc(p.from)}.</p>`;
    if (p.cut) h += `<p class="muted" style="margin:0 4px 10px">Only the first 60,000 characters are held. “Fetch the rest” on Your picks completes it at no cost.</p>`;
    if (p.ids.length) h += sect(`What has been drawn from it (${p.ids.length})`) + `<div class="card">${more(U, p.ids, 8, { clip: 220 })}</div>`;
    else if (p.text && p.read) h += `<p class="muted" style="margin:0 4px 10px">Read closely, but nothing from it passed the checks to be kept in memory.</p>`;
  }
  h += `${get("url") ? `<a class="btn light" target="_blank" rel="noopener" href="${esc(get("url"))}">Open original ↗</a>` : ""}
    <button class="btn light" data-act="unsave" data-key="${esc(slug)}">Remove from library</button>
    ${p && p.text ? askLink(`Drawing on the report "${p.title.slice(0, 100)}": `, "Consult with this report in view") : ""}
    <div class="card md" style="margin-top:12px">${md(stripFront(t).slice(0, 60000))}</div>`;
  view(h);
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const a = el.dataset.act;
  if (a !== "lib-attr" && a !== "lib-text" && a !== "lib-refetch" && a !== "lib-upload") return;
  try {
    if (a === "lib-upload") {
      const f = $("#libFile").files[0], say = (t) => { $("#upMsg").textContent = t; };
      if (!f) return toast("Choose a PDF first.");
      if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") return toast("That is not a PDF.");
      if (f.size > 20 * 1024 * 1024) return say(`That file is ${(f.size / 1048576).toFixed(0)} MB. The limit is 20 MB. If the report is online, save its link instead.`);
      el.disabled = true; say("Uploading…");
      const b64 = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => bad(new Error("Could not read the file.")); r.readAsDataURL(f); });
      const name = `${new Date().toISOString().slice(0, 10)}-${f.name.replace(/\.pdf$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report"}-${Date.now().toString(36).slice(-7)}.pdf`;
      try { await gh(`${R()}/contents/data/uploads/${name}`, { method: "PUT", body: JSON.stringify({ message: `upload: ${f.name.slice(0, 80)}`, content: b64, branch: "main" }) }); }
      catch (e) { el.disabled = false;
        return say(/403|404/.test(String(e.message)) ? "Your key on this phone can read files but not add them. One-time change: on GitHub open Settings → Developer settings → Personal access tokens → Fine-grained tokens → your Intel app key → Permissions → Contents → Read and write → Update. Then upload again. If GitHub gives you a new key, paste it in under You." : `Upload failed: ${e.message}`); }
      const link = $("#libFileLink").value.trim(), note = $("#libNote").value.trim();
      await cmd(`/save file data/uploads/${name}${/^https?:\/\//.test(link) ? `\nlink: ${link}` : ""}${note ? `\nnote: ${note}` : ""}`, "Uploaded. It appears here in a minute or two.");
      say("Uploaded. The text is being read out of it now; it appears below in a minute or two."); $("#libFile").value = ""; $("#libFileLink").value = ""; $("#libNote").value = ""; el.disabled = false; S.und = null;
    }
    if (a === "lib-refetch") {
      const urls = ((S.und || {}).picks || []).filter((p) => p.cut).map((p) => p.url);
      if (!urls.length) return toast("Nothing to fetch.");
      el.disabled = true; await cmd(`/save ${urls.join("\n")}`, "Fetching. The full texts appear in a few minutes."); S.und = null;
    }
    if (a === "lib-attr") {
      const sel = $("#attrSrc").value, other = $("#attrOther").value.trim(), author = $("#attrAuthor").value.trim();
      const lines = [];
      if (other) lines.push(`source: ${other}`); else if (sel === "__auto") lines.push("source:"); else if (sel && sel !== el.dataset.was) lines.push(`source: ${sel}`);
      if (author !== el.dataset.author) lines.push(`author: ${author}`);
      if (!lines.length) return toast("Nothing changed.");
      el.disabled = true; await cmd(`/attribute ${el.dataset.key}\n${lines.join("\n")}`, "Corrected. Counts update in about a minute."); S.und = null;
    }
    if (a === "lib-text") {
      const text = $("#libPaste").value.trim();
      if (text.length < 300) return toast("That looks too short to be the article.");
      el.disabled = true; await cmd(`/save text ${el.dataset.key}\n${text.slice(0, 60000)}`, text.length > 60000 ? "Added the first 60,000 characters. It updates in about a minute." : "Added. It updates in about a minute."); S.und = null;
    }
  } catch (e) { el.disabled = false; toast(String(e.message || e)); }
});

Object.assign(EXTRA_ROUTES, {
  understanding: () => screenUnderstanding(), body: (arg, q) => screenBody(arg, q), subject: (arg, q) => screenSubject(arg, q), tech: (arg) => screenTech(arg),
  f: (arg) => screenFinding(arg), assets: () => screenAssets(), asset: (arg) => screenAsset(arg),
  people: (arg, q) => screenPeople(q), source: (arg) => screenSource(arg), expert: (arg) => screenExpert(arg), research: () => screenResearch(),
  lib: (arg) => screenPick(arg),
});
