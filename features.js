/* Library, search, questions, chokepoints and sources screens.
   Loaded before app.js; uses its helpers ($, esc, gh, S, R, frame, view, md, toast, ...) at call time. */
"use strict";

const EV_CLASS = { Primary: "green", Reporting: "blue", Expert: "amber", Derivative: "grey", AI: "purple", Saved: "gold", Owner: "gold" };
const TYPE_LABEL = { item: "Item", exploration: "Exploration", brief: "Brief", alert: "Alert", inquiry: "Inquiry", answer: "Answer",
                     saved: "★ Saved", thread: "Thread", question: "Question", chokepoint: "Chokepoint" };

async function fileText(path) { return gh(`${R()}/contents/${path}?ref=main`, { raw: true, allow404: true }); }
const stripFront = (t) => String(t || "").replace(/^---\n[\s\S]*?\n---\n\n?/, "");

// Commands go to the app-commands issue; the backend applies them in about a minute.
async function cmd(text, okMsg) {
  const n = await healthIssue();
  await postComment(n, text);
  toast(okMsg || "Sent. Updates in about a minute.", 3500);
}

function segs(items, on) {
  return `<div class="seg">${items.map(([h, l]) => `<a href="${h}" class="${h === on ? "on" : ""}">${l}</a>`).join("")}</div>`;
}
const briefSegs = (on) => segs([["#today", "Today"], ["#briefs", "Briefs"], ["#saved", "★ Saved"], ["#search", "🔎 Search"]], on);
const threadSegs = (on) => segs([["#research", "Agenda"], ["#questions", "Questions"], ["#threads", "Models"], ["#chokepoints", "Chokes"], ["#findings", "Memory"]], on);

// ---------- saved reports ----------
async function screenSaved() {
  frame({ title: "Saved", sub: "Your library · part of the knowledge base", tab: "briefs" });
  await loadAll();
  const lib = (S.status || {}).library || [];
  let h = briefSegs("#saved");
  h += `<div class="card"><div class="kicker">Add an outside report</div>
    <textarea class="field" id="libUrl" rows="3" placeholder="https://… (web page or PDF). Several? One per line, optionally followed by a note."></textarea><input type="text" id="libNote" placeholder="Why it matters (optional, for a single link)" style="margin-top:8px">
    <details class="fold" style="margin-top:8px"><summary>The site blocks the app? Paste the text too</summary><textarea class="field" id="libText" rows="5" placeholder="Optional, for a single link. Some sites (Substack, OECD pages) refuse the app. Paste the article here and it is saved with the link."></textarea></details>
    <button class="btn" data-act="lib-add">Save to library</button>
    <details class="fold" style="margin-top:10px"><summary>Upload a PDF from this phone</summary>
      <input type="file" id="libFile" accept="application/pdf,.pdf" style="margin-top:8px;font-size:15px;max-width:100%">
      <input type="url" id="libFileLink" placeholder="Where it was published (link, optional)" style="margin-top:8px">
      <p class="muted" style="margin-top:6px">Up to 20 MB. With the link, the report is filed under its source; without it, you can set the source afterwards. The “why it matters” note above is saved with it.</p>
      <button class="btn" data-act="lib-upload">Upload PDF</button><p id="upMsg" class="muted" style="margin-top:8px"></p></details>
    <a class="btn light" href="#people?v=picks">Your picks by source</a>
    <p class="muted" style="margin-top:6px">To save a brief, alert or answer, tap ☆ on it.</p></div>`;
  h += lib.length ? lib.map((e) => `<a class="card" href="${e.issue ? `#read/${e.issue}` : `#lib/${encodeURIComponent(e.slug)}`}">
      <div class="kicker">★ ${e.kind === "dossier" ? "Year in review" : e.kind === "issue" ? "From this app" : "Outside report"} · saved ${esc(e.saved || "")}</div>
      <h2>${esc(e.title || e.slug)}</h2>${e.kind === "url" && e.text === false ? `<p><span class="pill red">Link only, no text</span></p>` : ""}${e.note ? `<p class="muted">${esc(e.note)}</p>` : ""}</a>`).join("")
    : `<div class="empty">Nothing saved yet.</div>`;
  view(h);
}

async function screenLib(slug) {
  frame({ title: "Saved report", small: true, back: "#saved", tab: "briefs" });
  const t = await fileText(`data/library/${decodeURIComponent(slug)}.md`);
  if (!t) return view(`<div class="empty">Not found. It may still be saving: try again in a minute.</div>`);
  const meta = (t.match(/^---\n([\s\S]*?)\n---/) || [])[1] || "";
  const get = (k) => ((meta.match(new RegExp(`^${k}: (.*)$`, "m")) || [])[1] || "").replace(/^['"]|['"]$/g, "");
  frame({ title: get("title") || "Saved report", sub: `saved ${get("saved")}`, small: true, back: "#saved", tab: "briefs" });
  view(`${get("url") ? `<a class="btn light" target="_blank" rel="noopener" href="${esc(get("url"))}">Open original ↗</a>` : ""}
    <button class="btn light" data-act="unsave" data-key="${esc(decodeURIComponent(slug))}">Remove from library</button>
    <div class="card md" style="margin-top:12px">${md(stripFront(t).slice(0, 60000))}</div>`);
}

async function screenDoc(path) {
  const p = decodeURIComponent(path);
  frame({ title: p.split("/").pop().replace(/\.md$/, ""), small: true, back: "#search", tab: "briefs" });
  const t = await fileText(p);
  view(t ? `<div class="card md">${md(t)}</div>` : `<div class="empty">Not found.</div>`);
}

// ---------- search ----------
let KB = null;
async function loadKB(force) {
  if (KB && !force) return KB;
  const t = await fileText("data/kb/index.json");
  KB = t ? JSON.parse(t).records : [];
  return KB;
}

function kbLink(r) {
  if (r.type === "item" || r.type === "exploration") return { href: r.link, ext: true };
  if (r.type === "saved") return { href: r.issue ? `#read/${r.issue}` : `#lib/${encodeURIComponent(r.slug || "")}` };
  if (r.type === "thread") return { href: r.link };
  if (r.type === "question") return { href: "#questions" };
  if (r.type === "chokepoint") return { href: "#chokepoints" };
  return { href: `#doc/${encodeURIComponent(r.link)}` };
}

async function screenSearch(q) {
  frame({ title: "Search", sub: "Everything the app has collected, written and saved", tab: "briefs" });
  view(briefSegs("#search") + `<div class="card"><input type="search" id="kbq" placeholder="e.g. helium, Module-LWE, Quantinuum" value="${esc(q || "")}">
    <div class="chips" style="margin-top:8px">${["all", "saved", "brief", "item", "inquiry", "thread"].map((t, i) => `<button class="chip${i ? "" : " on"}" data-kbt="${t}">${t === "all" ? "All" : TYPE_LABEL[t]}</button>`).join("")}</div></div><div id="kbres"></div>`);
  const input = $("#kbq");
  let type = "all";
  const run = async () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const box = $("#kbres"); if (!box) return;
    if (!words.length) { box.innerHTML = `<div class="empty">Type to search briefs, alerts, inquiries, answers, your saved reports, thread models, questions, chokepoints and every high-scoring item.</div>`; return; }
    box.innerHTML = `<div class="empty">Searching…</div>`;
    const recs = await loadKB();
    const scored = [];
    for (const r of recs) {
      if (type !== "all" && r.type !== type) continue;
      const title = (r.title || "").toLowerCase(), hay = `${title} ${(r.text || "").toLowerCase()} ${(r.source || "").toLowerCase()}`;
      if (!words.every((w) => hay.includes(w))) continue;
      let sc = words.reduce((a, w) => a + (title.includes(w) ? 5 : 0) + Math.min(5, hay.split(w).length - 1), 0);
      if (r.type === "saved") sc += 4;
      scored.push([sc, r]);
    }
    scored.sort((a, b) => b[0] - a[0] || String(b[1].date || "").localeCompare(String(a[1].date || "")));
    box.innerHTML = scored.length ? `<p class="muted" style="margin:0 4px 8px">${scored.length} result${scored.length > 1 ? "s" : ""}</p>` + scored.slice(0, 40).map(([, r]) => {
      const l = kbLink(r);
      const snippet = (() => { const t = r.text || ""; const i = t.toLowerCase().indexOf(words[0]); return i < 0 ? t.slice(0, 140) : (i > 60 ? "…" : "") + t.slice(Math.max(0, i - 60), i + 120) + "…"; })();
      return `<a class="card" href="${esc(l.href)}"${l.ext ? ' target="_blank" rel="noopener"' : ""}>
        <div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap"><span class="pill grey">${TYPE_LABEL[r.type] || r.type}</span>
        ${r.evidence ? `<span class="pill ${EV_CLASS[r.evidence] || "grey"}">${esc(r.evidence)}</span>` : ""}${r.score ? `<span class="muted">score ${r.score}</span>` : ""}</div>
        <h2 style="margin-top:6px">${esc(r.title || "")}</h2><p class="muted">${esc(snippet)}</p>
        <p class="muted">${esc(r.source || "")}${r.date ? " · " + esc(r.date) : ""}${l.ext ? " ↗" : ""}</p></a>`;
    }).join("") : `<div class="empty">No matches.</div>`;
    history.replaceState(null, "", `#search?q=${encodeURIComponent(input.value)}`);
  };
  let tmr; input.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(run, 250); });
  document.querySelectorAll("[data-kbt]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-kbt]").forEach((x) => x.classList.remove("on")); b.classList.add("on"); type = b.dataset.kbt; run(); }));
  if (q) run(); else { run(); input.focus(); }
}

// ---------- questions register ----------
const CRIT = [["decision_value", "Decision value"], ["uncertainty", "Uncertainty"], ["tractability", "Tractability"],
              ["neglectedness", "Neglected"], ["timeliness", "Timeliness"], ["comparative_advantage", "Your edge"]];

async function screenQuestions() {
  await loadAll();
  const qs = ((S.status || {}).questions || []).slice().sort((a, b) => (["closed", "answered"].includes(a.status) - ["closed", "answered"].includes(b.status)) || b.priority - a.priority);
  frame({ title: "Questions", sub: "Researched weekly, highest priority first", tab: "threads" });
  let h = threadSegs("#questions");
  h += `<div class="card"><div class="kicker">Add a question</div><textarea class="field" id="newq" placeholder="What do you want investigated?"></textarea>
    <button class="btn" data-act="q-add">Add (scored automatically)</button></div>`;
  h += qs.length ? qs.map((q, i) => {
    const sc = q.scores || {}, f = (q.findings || []).slice(-1)[0];
    const closed = ["closed", "answered"].includes(q.status);
    return `<div class="card"${closed ? ' style="opacity:.6"' : ""}><div class="row"><span class="kicker" style="margin:0">${closed ? "" : `#${i + 1} · `}${esc(q.id)} · priority ${q.priority}</span>
      <span class="pill ${q.status === "open" ? "grey" : q.status === "partial" ? "amber" : "green"}">${esc(q.status)}</span></div>
      <p style="margin:6px 0;font-size:15.5px">${esc(q.plain || q.text)}</p>
      ${q.why ? `<p class="muted" style="margin:4px 0"><b>Why it matters.</b> ${esc(q.why)}</p>` : ""}
      ${q.plain ? `<details style="margin:4px 0"><summary class="muted">Exact wording</summary><p class="muted" style="margin:4px 0">${esc(q.text)}</p></details>` : ""}
      ${(q.depends_on || []).length ? `<p class="muted" style="margin:4px 0">⏳ Waits on ${esc(q.depends_on.join(", "))}: ranked lower until that is answered</p>` : ""}
      ${(q.blocks || []).length ? `<p class="muted" style="margin:4px 0">🔑 ${esc(q.blocks.join(", "))} wait${q.blocks.length > 1 ? "" : "s"} on this: ranked higher</p>` : ""}
      <details><summary class="muted">Why this rank${q.owner_boost ? ` · your boost ${q.owner_boost > 0 ? "+" : ""}${q.owner_boost}` : ""}</summary>
        ${CRIT.map(([k, l]) => `<div class="row" style="margin:3px 0"><span class="muted">${l}</span><span>${"●".repeat(sc[k] || 0)}<span style="color:#ddd">${"●".repeat(5 - (sc[k] || 0))}</span></span></div>`).join("")}
        ${q.rationale ? `<p class="muted">${esc(q.rationale)}</p>` : ""}<p class="muted">From: ${esc(q.origin || "")} · added ${esc(q.added || "")}${q.thread ? ` · thread ${q.thread}` : ""}</p></details>
      ${f ? `<p class="muted" style="margin-top:6px">Last inquiry ${esc(f.date)}: ${esc(f.summary || "")} ${f.issue ? `<a href="#read/${f.issue}">Read ›</a>` : ""}</p>${f.note ? `<p class="muted" style="margin-top:4px">⚠️ ${esc(f.note)}</p>` : ""}` : ""}
      <div>${closed ? `<button class="btn light" data-act="q" data-c="reopen ${q.id}">Reopen</button>` :
        `<button class="btn light" data-act="q" data-c="up ${q.id}">↑</button><button class="btn light" data-act="q" data-c="down ${q.id}">↓</button>
         <button class="btn light" data-act="q" data-c="close ${q.id}">Close</button><button class="btn" data-act="inquire" data-q="${q.id}">Research now (≈ $1)</button>`}</div></div>`;
  }).join("") : `<div class="empty">No questions yet. Weekly briefs add some, or add your own above.</div>`;
  view(h);
}

// ---------- chokepoints ----------
const riskColor = (r) => r == null ? "#ececf0" : r >= 16 ? "#d64545" : r >= 10 ? "#f0a030" : r >= 5 ? "#f5d76e" : "#a8d5a2";

async function screenChokepoints() {
  await loadAll();
  const cps = (S.status || {}).chokepoints || [];
  frame({ title: "Chokepoints", sub: "Quantum supply chain · severity × likelihood", tab: "threads" });
  let h = threadSegs("#chokepoints");
  const rated = cps.filter((c) => c.risk != null).sort((a, b) => b.risk - a.risk);
  h += `<div class="card"><div class="kicker">Heatmap</div><div class="heat">${[5, 4, 3, 2, 1].map((s) =>
      `<div class="hrow"><span class="hl">${s}</span>${[1, 2, 3, 4, 5].map((l) => { const here = rated.filter((c) => c.current.severity === s && c.current.likelihood === l);
        return `<span class="hc" style="background:${riskColor(s * l)}">${here.map((c) => esc(c.id)).join(" ")}</span>`; }).join("")}</div>`).join("")}
      <div class="hrow"><span class="hl"></span>${[1, 2, 3, 4, 5].map((l) => `<span class="hl" style="flex:1;text-align:center">${l}</span>`).join("")}</div></div>
      <p class="muted">Up: severity · across: likelihood · ${rated.length} of ${cps.length} rated. Unrated ones need your judgment.</p></div>`;
  const cats = [...new Set(cps.map((c) => c.category || "other"))];
  for (const cat of cats) {
    h += `<div class="kicker" style="margin:14px 6px 6px">${esc(cat)}</div>`;
    h += cps.filter((c) => (c.category || "other") === cat).sort((a, b) => (b.risk ?? -1) - (a.risk ?? -1)).map((c) => {
      const cur = c.current || {}, snaps = c.snapshots || [], prev = snaps.length > 1 ? snaps[snaps.length - 2] : null;
      const trend = prev && cur.severity ? (cur.severity * cur.likelihood > prev.severity * prev.likelihood ? "▲" : cur.severity * cur.likelihood < prev.severity * prev.likelihood ? "▼" : "") : "";
      return `<details class="card"><summary style="list-style:none"><div class="row"><span><span class="dot" style="background:${riskColor(c.risk)};width:12px;height:12px"></span> <b>${esc(c.id)}</b> ${esc(c.name)}</span>
        <span>${c.risk != null ? `<b>${cur.severity}×${cur.likelihood}</b> ${trend}` : `<span class="pill grey">unrated</span>`}</span></div>
        ${cur.by ? `<p class="muted" style="margin:4px 0 0 18px">rated by ${cur.by === "owner" ? "you" : "the analyst"} · ${esc(cur.date)}</p>` : ""}</summary>
        <p style="margin-top:8px">${esc(c.why || "")}</p>
        ${snaps.length ? `<div class="kicker" style="margin-top:8px">History</div>` + snaps.slice().reverse().map((s) => `<p class="muted" style="margin:4px 0">${esc(s.date)} · ${s.severity}×${s.likelihood} by ${s.by === "owner" ? "you" : "analyst"} (${esc(s.confidence || "")}): ${esc(s.reason || "")}
          ${(s.evidence || []).map((u) => `<a target="_blank" rel="noopener" href="${esc(u)}">source ↗</a>`).join(" ")}</p>`).join("") : ""}
        <div class="kicker" style="margin-top:10px">Your rating</div>
        <div class="row" style="gap:8px"><label class="muted">Severity <select id="sev-${c.id}">${[1, 2, 3, 4, 5].map((v) => `<option${v === (cur.severity || 3) ? " selected" : ""}>${v}</option>`).join("")}</select></label>
        <label class="muted">Likelihood <select id="lik-${c.id}">${[1, 2, 3, 4, 5].map((v) => `<option${v === (cur.likelihood || 3) ? " selected" : ""}>${v}</option>`).join("")}</select></label></div>
        <input type="text" id="why-${c.id}" placeholder="Why (your reasoning)" style="margin-top:8px"><button class="btn" data-act="rate" data-id="${c.id}">Save rating</button></details>`;
    }).join("");
  }
  h += `<div class="card"><div class="kicker">Add a chokepoint</div><input type="text" id="cpName" placeholder="Name, e.g. Gallium arsenide wafers">
    <input type="text" id="cpCat" placeholder="Category (cryogenics, materials, photonics…)" style="margin-top:8px"><input type="text" id="cpWhy" placeholder="Why it may matter" style="margin-top:8px">
    <button class="btn" data-act="cp-add">Add</button></div>`;
  view(h);
}

// ---------- sources ----------
async function screenSources() {
  await loadAll();
  const src = (S.status || {}).sources || [];
  frame({ title: "Sources", sub: "Your favorites, second favorites, and how each performs", back: "#you", tab: "you" });
  const row = (s) => `<div class="card"><div class="row"><b>${esc(s.name)}</b>${s.has_feed ? "" : `<span class="pill grey">search only</span>`}</div>
    <p class="muted" style="margin:4px 0">${s.items ? `${s.items} items · ${s.strong} strong${s.hit_rate != null ? ` (${Math.round(100 * s.hit_rate)}%)` : ""} · ${s.used_in_reports} used in reports · first to report ${s.first_to_report}×` : "No items yet"}${s.last_item ? ` · last ${esc(String(s.last_item).slice(0, 10))}` : ""}</p>
    <div>${s.tier !== "favorite" ? `<button class="btn light" data-act="src" data-c="favorite" data-name="${esc(s.name)}">★ Favorite</button>` : ""}
      ${s.tier !== "second" ? `<button class="btn light" data-act="src" data-c="second" data-name="${esc(s.name)}">☆ Second</button>` : ""}
      ${["favorite", "second"].includes(s.tier) ? `<button class="btn light" data-act="src" data-c="remove" data-name="${esc(s.name)}">Remove</button>` : ""}</div></div>`;
  let h = `<div class="card"><div class="kicker">Add a source</div><input type="text" id="srcName" placeholder="Name, e.g. Craig Gidney">
    <input type="url" id="srcUrl" placeholder="Link (blog, newsletter or site; optional)" style="margin-top:8px">
    <button class="btn" data-act="src-add" data-c="favorite">Add as favorite</button><button class="btn light" data-act="src-add" data-c="second">Add as second</button>
    <p class="muted" style="margin-top:6px">With a link, the app looks for a feed to read daily. Without one, the weekly brief searches for it.</p></div>`;
  for (const [t, label, note] of [["favorite", "★ Favorites", "Read daily, ranked up, searched weekly if their feed fails"], ["second", "☆ Second favorites", "Read, with normal weight"]]) {
    const rows = src.filter((s) => s.tier === t);
    h += `<div class="kicker" style="margin:16px 6px 2px">${label} (${rows.length})</div><p class="muted" style="margin:0 6px 8px">${note}</p>` + (rows.map(row).join("") || `<div class="empty">None</div>`);
  }
  const other = src.filter((s) => !["favorite", "second"].includes(s.tier) && s.items);
  if (other.length) h += `<details style="margin-top:12px"><summary class="kicker" style="margin:6px">Other sources the app reads (${other.length})</summary>${other.map(row).join("")}</details>`;
  view(h);
}

// optimistic local change so the screen reacts instantly; the backend confirms within a minute
function localSource(name, tier) {
  const src = (S.status || {}).sources || [];
  const s = src.find((x) => x.name === name);
  if (tier === "remove") { if (s) s.tier = "other"; } else if (s) s.tier = tier;
  else src.push({ name, tier, has_feed: false, items: 0, strong: 0, used_in_reports: 0, first_to_report: 0 });
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const a = el.dataset.act;
  const known = ["lib-add", "unsave", "save", "q-add", "q", "inquire", "rate", "cp-add", "src", "src-add", "finding", "ffilter"];
  if (!known.includes(a)) return;
  try {
    if (a === "lib-add") { const u = $("#libUrl").value.trim(); const n = (u.match(/https?:\/\/\S+/g) || []).length;
      if (!n) return toast("Paste a link starting with https://");
      const pasted = n === 1 ? $("#libText").value.trim().slice(0, 60000) : "";
      el.disabled = true; await cmd(n > 1 ? `/save ${u}` : `/save ${u} ${$("#libNote").value.trim()}${pasted ? `\nTEXT:\n${pasted}` : ""}`, n > 1 ? `Saving ${n} reports. They appear here in a few minutes.` : "Saving. It appears here in about a minute.");
      $("#libUrl").value = ""; $("#libNote").value = ""; $("#libText").value = ""; el.disabled = false; }
    if (a === "unsave") { if (!confirm("Remove from your library?")) return; await cmd(`/unsave ${el.dataset.key}`, "Removed."); location.hash = "#saved"; }
    if (a === "save") { el.disabled = true; const n = +el.dataset.n, on = el.dataset.on === "1";
      await postComment(n, on ? "/unsave" : "/save"); el.textContent = on ? "☆ Save" : "★ Saved"; el.dataset.on = on ? "0" : "1"; el.disabled = false;
      toast(on ? "Removed from your library." : "Saved to your library and the knowledge base."); }
    if (a === "q-add") { const t = $("#newq").value.trim(); if (t.length < 8) return toast("Write the question first.");
      el.disabled = true; await cmd(`/q add ${t}`, "Added. It gets scored and ranked in about a minute."); $("#newq").value = ""; el.disabled = false; }
    if (a === "finding") { el.disabled = true; await cmd(`/finding ${el.dataset.c}`, "Done. Memory updates in about a minute."); }
    if (a === "ffilter") { S.ffilter = el.dataset.c; screenFindings(); }
    if (a === "q") { el.disabled = true; await cmd(`/q ${el.dataset.c}`, "Done. The order updates in about a minute."); }
    if (a === "inquire") { if (!confirm("Research this question now? About $1 from your research reserve, 3–6 minutes. The result arrives as a new issue in Briefs.")) return;
      el.disabled = true; await cmd(`/inquire ${el.dataset.q}`, "Research started. It will appear in Briefs."); }
    if (a === "rate") { const id = el.dataset.id; el.disabled = true;
      await cmd(`/choke ${id} ${$(`#sev-${id}`).value} ${$(`#lik-${id}`).value} ${$(`#why-${id}`).value.trim()}`, "Rating saved. It shows here in about a minute."); }
    if (a === "cp-add") { const n = $("#cpName").value.trim(); if (!n) return toast("Name it first.");
      el.disabled = true; await cmd(`/choke add ${n} | ${$("#cpCat").value.trim() || "other"} | ${$("#cpWhy").value.trim()}`, "Added. It shows here in about a minute."); }
    if (a === "src") { const c = el.dataset.c, name = el.dataset.name;
      if (c === "remove" && !confirm(`Stop following ${name}?`)) return;
      el.disabled = true; await cmd(`/source ${c} ${name}`, c === "remove" ? "Removed." : `Moved to ${c === "favorite" ? "favorites" : "second favorites"}.`);
      localSource(name, c); screenSources(); }
    if (a === "src-add") { const name = $("#srcName").value.trim(), url = $("#srcUrl").value.trim(); if (!name && !url) return toast("Give a name or a link.");
      el.disabled = true; await cmd(`/source ${el.dataset.c} ${name} ${url}`.trim(), "Added. Feed check takes about a minute.");
      localSource(name || url, el.dataset.c); screenSources(); }
  } catch (e) { toast(e.message, 5000); el.disabled = false; }
});

// routes added to app.js's router
// ---------- findings ledger (persistent memory) ----------
async function screenFindings() {
  await loadAll();
  const F = (S.status || {}).findings || { total: 0, items: [], by_status: {} };
  frame({ title: "Memory", sub: "What the app has learned and can reuse", tab: "threads" });
  const SL = { verified: ["Confirmed by you", "green"], corroborated: ["Two sources agree", "green"], extracted: ["One source, unverified", "amber"],
               unsourced: ["No source yet", "grey"], contested: ["Contested", "amber"] };
  const filt = S.ffilter || "all";
  let h = threadSegs("#findings");
  if (!F.total) return view(h + `<div class="empty">Nothing stored yet. Research runs add findings here, each with the exact passage that supports it.</div>`);
  h += `<div class="card"><div class="kicker">${F.total} findings</div><p class="muted" style="margin:4px 0 8px">Nothing here counts as established until two independent sources agree or you confirm it. Being reused does not raise trust.</p>` +
    [["all", `All ${F.total}`]].concat(Object.keys(SL).filter((k) => F.by_status[k]).map((k) => [k, `${SL[k][0]} ${F.by_status[k]}`]))
      .map(([k, l]) => `<button class="btn${filt === k ? "" : " light"}" data-act="ffilter" data-c="${k}" style="padding:6px 10px;font-size:13px">${esc(l)}</button>`).join("") + `</div>`;
  const items = F.items.filter((f) => filt === "all" || f.status === filt);
  h += items.map((f) => {
    const [label, color] = SL[f.status] || [f.status, "grey"];
    return `<div class="card"><div class="row"><span class="kicker" style="margin:0">${esc(f.kind)}${f.as_of ? ` · ${esc(f.as_of)}` : ""}</span><span class="pill ${color}">${esc(label)}</span></div>
      <p style="margin:6px 0;font-size:15.5px">${esc(f.statement)}</p>
      ${f.conditions ? `<p class="muted" style="margin:4px 0"><b>Holds when.</b> ${esc(f.conditions)}</p>` : ""}
      ${f.attributed_to ? `<p class="muted" style="margin:4px 0">From: ${esc(f.attributed_to)}</p>` : ""}
      ${(f.implications || []).map((i) => `<p class="muted" style="margin:4px 0">→ Thread ${i.thread}: ${esc(i.text)}</p>`).join("")}
      ${(f.evidence || []).length ? `<details style="margin:4px 0"><summary class="muted">Evidence (${f.evidence.length})</summary>` + f.evidence.map((e) =>
        `<p class="muted" style="margin:6px 0;border-left:3px solid #ddd;padding-left:8px">“${esc(e.quote)}”<br><a href="${esc(e.link)}" target="_blank" rel="noopener">${esc(e.source || "source")}</a> ${esc(e.date || "")} · ${e.stance === "contradicts" ? "contradicts" : "supports"} · ${e.quote_checked ? "✓ quote found in source" : "quote not checked"}</p>`).join("") + `</details>` : ""}
      <p class="muted" style="margin:4px 0">${esc(f.id)}${(f.threads || []).length ? ` · threads ${f.threads.join(", ")}` : ""} · given to ${f.offered} later investigations, used by ${f.cited}</p>
      <div>${f.status === "verified" ? "" : `<button class="btn light" data-act="finding" data-c="verify ${f.id}">✓ I confirm this</button>`}
        ${f.status === "contested" ? "" : `<button class="btn light" data-act="finding" data-c="contest ${f.id}">Doubtful</button>`}
        <button class="btn light" data-act="finding" data-c="retract ${f.id}">Remove</button></div></div>`;
  }).join("") || `<div class="empty">None in this group.</div>`;
  view(h);
}

const EXTRA_ROUTES = {
  findings: () => screenFindings(),
  saved: () => screenSaved(), lib: (arg) => screenLib(arg), doc: (arg) => screenDoc(arg),
  search: (arg, query) => screenSearch(new URLSearchParams(query || "").get("q") || ""),
  questions: () => screenQuestions(), chokepoints: () => screenChokepoints(), sources: () => screenSources(),
};
