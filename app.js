/* Intel — phone front end for the private research repo.
   All data stays in the private GitHub repo; this page reads it with the owner's
   fine-grained token, which is stored only on this device. */
"use strict";

const DEFAULT_REPO = "socisawe/qai-intel-app-plan";
const API = "https://api.github.com";
const S = { issues: null, status: null, threads: null, comments: {}, loadedAt: 0 };

// ---------- small helpers ----------
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const token = () => localStorage.getItem("intel.token") || "";
const repo = () => localStorage.getItem("intel.repo") || DEFAULT_REPO;
const fmtDate = (iso) => { if (!iso) return ""; const d = new Date(iso); return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); };
const ago = (iso) => { const m = (Date.now() - new Date(iso)) / 60000; if (m < 1) return "just now"; if (m < 60) return `${Math.round(m)} min ago`; if (m < 1440) return `${Math.round(m / 60)} h ago`; return `${Math.round(m / 1440)} d ago`; };
const money = (x) => `$${(+x || 0).toFixed(2)}`;

function md(text) {
  const html = marked.parse(String(text || ""), { gfm: true, breaks: false });
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ["open"], FORBID_TAGS: ["style", "form", "input", "iframe"] });
  const box = document.createElement("div");
  box.innerHTML = clean;
  box.querySelectorAll("a[href]").forEach((a) => { if (!a.getAttribute("href").startsWith("#")) { a.target = "_blank"; a.rel = "noopener noreferrer"; } });
  // an interactive model arrives as a fenced block of JSON; initModels (explore.js) turns the placeholder into sliders
  box.querySelectorAll("pre > code.language-model").forEach((c) => { const d = document.createElement("div"); d.className = "model"; d.dataset.spec = c.textContent; c.parentElement.replaceWith(d); });
  return box.innerHTML;
}

function toast(msg, ms = 2600) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), ms);
}

// ---------- GitHub API ----------
async function gh(path, opts = {}) {
  const res = await fetch(API + path, {
    cache: "no-store",
    ...opts,
    headers: { Authorization: `Bearer ${token()}`, Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (res.status === 401) throw new Error("Your key was rejected. Check it in You → Settings.");
  if (res.status === 404 && opts.allow404) return null;
  if (!res.ok) throw new Error(`GitHub said ${res.status}${res.status === 403 ? " (key may lack a permission)" : ""}`);
  if (res.status === 204) return null;
  return opts.raw ? res.text() : res.json();
}
const R = () => `/repos/${repo()}`;

async function fileJSON(path) {
  const t = await gh(`${R()}/contents/${path}?ref=main`, { raw: true, allow404: true });
  return t ? JSON.parse(t) : null;
}

// GitHub returns at most 100 issues a page; keep reading pages until a short one (up to 2,000 issues).
async function allIssues() {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const batch = await gh(`${R()}/issues?state=all&per_page=100&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

// The cache only speeds up the next start. Phone storage is small, so if the full copy does not fit,
// keep a lighter one, and if even that fails, keep none. Never let caching break loading.
function saveCache() {
  const slim = (S.issues || []).map((i) => ({ ...i, body: String(i.body || "").slice(0, 600) }));
  for (const c of [{ issues: S.issues, status: S.status, threads: S.threads }, { issues: slim, status: S.status, threads: [] }]) {
    try { localStorage.setItem("intel.cache", JSON.stringify({ ...c, at: S.loadedAt })); return; } catch (_) { /* too large: try lighter */ }
  }
  try { localStorage.removeItem("intel.cache"); } catch (_) { /* nothing more to do */ }
}

async function loadAll(force = false) {
  if (!force && S.issues && Date.now() - S.loadedAt < 60000) return;
  const btn = $("#refresh"); btn.classList.add("spin");
  try {
    const [issues, status, threads] = await Promise.all([
      allIssues(),
      fileJSON("data/status.json").catch(() => null),
      fileJSON("threads/index.json").catch(() => null),
    ]);
    S.issues = issues.filter((i) => !i.pull_request);
    S.status = status; S.threads = threads || []; S.loadedAt = Date.now(); S.comments = {};
    saveCache();
  } finally { btn.classList.remove("spin"); }
}

async function comments(n, force = false) {
  if (!force && S.comments[n]) return S.comments[n];
  S.comments[n] = await gh(`${R()}/issues/${n}/comments?per_page=100`);
  return S.comments[n];
}

const labels = (i) => i.labels.map((l) => l.name);
const kind = (i) => {
  const L = labels(i);
  if (L.includes("weekly-brief")) return "brief";
  if (L.includes("daily-note")) return "note";
  if (L.includes("inquiry")) return "inquiry";
  if (L.includes("dossier")) return "dossier";
  if (L.includes("primer")) return "primer";
  if (L.includes("eval")) return "eval";
  if (L.includes("findings")) return "memory";
  if (L.includes("health")) return "health";
  if (L.includes("thread")) return "thread";
  if (L.includes("run-failed")) return "failed";
  if (i.user && i.user.login && !i.user.login.endsWith("[bot]")) return "ask";
  return "other";
};
const isBot = (u) => !u || u.type === "Bot" || (u.login || "").endsWith("[bot]");

async function healthIssue() {
  await loadAll();
  const h = S.issues.find((i) => kind(i) === "health" && i.state === "open");
  if (h) return h.number;
  const created = await gh(`${R()}/issues`, { method: "POST", body: JSON.stringify({ title: "App commands", body: "/help", labels: ["health"] }) });
  return created.number;
}

async function postComment(n, body) {
  const c = await gh(`${R()}/issues/${n}/comments`, { method: "POST", body: JSON.stringify({ body }) });
  (S.comments[n] = S.comments[n] || []).push(c);
  return c;
}

// ---------- extracting things from text ----------
function questionFrom(body) {
  const m = String(body || "").match(/\*\*(?:Question for you|One question for you|Your call)[^*]*\*\*:?\s*([^\n]+)/i);
  return m ? m[1].trim() : null;
}
function firstPara(body, n = 220) {
  const t = String(body || "").replace(/<[^>]+>/g, "").split(/\n\s*\n/).map((x) => x.replace(/[#*_>`]/g, "").trim()).find((x) => x.length > 40) || "";
  return t.length > n ? t.slice(0, n).trim() + "…" : t;
}

// ---------- rendering frame ----------
function frame({ title, sub = "", back = "", small = false, tab }) {
  $("#title").textContent = title; $("#title").className = small ? "small" : "";
  $("#sub").textContent = sub;
  $("#back").innerHTML = back ? `<a href="${back}">‹ Back</a>` : "";
  const on = { briefs: "today" }[tab] || tab;  // Briefs, Saved and Search live under Developments
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === on));
  document.title = title;
  window.scrollTo(0, 0);
}
const view = (html) => { $("#view").innerHTML = html; };
new MutationObserver(() => initModels($("#view"))).observe($("#view"), { childList: true, subtree: true });

// ---------- screens ----------
async function screenToday() {
  frame({ title: "Today", sub: new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }), tab: "today" });
  await loadAll();
  const week = Date.now() - 7 * 864e5;
  const notes = S.issues.filter((i) => kind(i) === "note" && new Date(i.created_at) > week);
  const briefs = S.issues.filter((i) => kind(i) === "brief");
  const latestBrief = briefs[0];
  const dismissed = JSON.parse(localStorage.getItem("intel.dismissed") || "[]");
  let html = "";

  for (const n of notes.slice(0, 2)) {
    html += `<a class="card alert" href="#read/${n.number}"><div class="kicker">⚡ Alert · ${ago(n.created_at)}</div>
      <h2>${esc(n.title.replace(/^⚡\s*/, ""))}</h2><p class="muted" style="font-size:14px;color:#3a3a3c">${esc(firstPara(n.body))}</p></a>`;
  }
  const qSource = [...notes, ...briefs.slice(0, 1)].find((i) => questionFrom(i.body) && !dismissed.includes(i.number));
  if (qSource) {
    html += `<div class="card"><div class="kicker">❓ One question for you · ~1 min</div><p style="font-size:15.5px">${esc(questionFrom(qSource.body))}</p>
      <a class="btn" href="#read/${qSource.number}?reply=1">Answer</a><button class="btn light" data-act="dismiss" data-n="${qSource.number}">Skip</button></div>`;
  }
  const st = S.status || {};
  const changes = (st.model_changes || []).slice(0, 3);
  const props = Object.entries(st.proposals || {});
  if (changes.length || props.length) {
    html += `<div class="card"><div class="kicker">🧭 Your models moved</div>` +
      changes.map((c) => `<a href="#thread/${c.thread}" style="display:block;color:inherit;text-decoration:none;margin:4px 0">T${c.thread} · ${esc(c.change.slice(0, 120))}</a>`).join("") +
      props.map(([t, n]) => `<a class="row" href="#thread/${t}" style="color:inherit;text-decoration:none;margin-top:6px"><span>T${t} · ${n} proposed change${n > 1 ? "s" : ""}</span><span class="muted">Review ›</span></a>`).join("") + `</div>`;
  }
  const anoms = (st.anomalies || []).filter((a) => a.kind !== "note");
  const mem = ((S.status || {}).findings || {}).digest;
  if (mem && mem.total) {
    const tone = mem.verdict === "Needs attention" ? "#a3261b" : mem.verdict === "On track" ? "#1f7a3a" : "#6e6e73";
    html += `<div class="card${mem.flags.length ? " alert" : ""}"><div class="row"><span class="kicker" style="margin:0">🧠 Memory</span><b style="color:${tone};font-size:14px">${esc(mem.verdict)}</b></div>
      <p style="margin:6px 0">${mem.total} findings · ${mem.new} new this week · ${mem.runs ? `${mem.runs_used} of ${mem.runs} research runs used one` : "no research run used memory this week"}${mem.checked ? ` · ${mem.checked_right} of ${mem.checked} you checked were right` : ""}</p>` +
      mem.flags.map((x) => `<p style="margin:6px 0;color:#a3261b">⚠️ ${esc(x)}</p>`).join("") +
      (mem.sample.length ? `<p class="muted" style="margin:8px 0 2px">One-minute check. Is each of these right?</p>` + mem.sample.map((x) =>
        `<div style="margin:8px 0;padding-top:8px;border-top:1px solid #eee"><p style="margin:0 0 4px">${esc(x.statement)}</p>
         ${x.quote ? `<p class="muted" style="margin:0 0 6px;border-left:3px solid #ddd;padding-left:8px">“${esc(x.quote)}” ${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.source || "source")}</a>` : ""}</p>` : `<p class="muted" style="margin:0 0 6px">${esc(x.trust)}</p>`}
         <button class="btn light" data-act="finding" data-c="verify ${x.id}">✓ Right</button><button class="btn light" data-act="finding" data-c="retract ${x.id}">✗ Wrong</button><button class="btn light" data-act="finding" data-c="contest ${x.id}">Unsure</button></div>`).join("") : "") +
      `<a class="muted" href="#findings" style="display:block;margin-top:8px">See all memory ›</a></div>`;
  }
  if (anoms.length) html += `<div class="card"><div class="kicker">📊 Unusual this week</div>` + anoms.slice(0, 4).map((a) => `<p style="margin:4px 0">${esc(a.text)}</p>`).join("") + `</div>`;
  const inq = S.issues.find((i) => kind(i) === "inquiry" && new Date(i.created_at) > week);
  if (inq) html += `<a class="card" href="#read/${inq.number}" style="display:block"><div class="kicker">🔎 This week's inquiry</div><h2>${esc(inq.title.replace(/^Inquiry — /, ""))}</h2></a>`;
  const topQ = ((st.questions || []).filter((q) => ["open", "partial"].includes(q.status))[0]);
  if (topQ && !inq) html += `<a class="card" href="#questions" style="display:block"><div class="kicker">🔎 Next inquiry (Wednesday)</div><p>${esc(topQ.text)}</p></a>`;
  html += `<div class="card"><div class="kicker">📰 Weekly brief</div>` +
    (latestBrief ? `<a href="#read/${latestBrief.number}" style="color:inherit"><b>${esc(latestBrief.title)}</b></a><p class="muted">${ago(latestBrief.created_at)}</p>` : `<p class="muted">No brief yet.</p>`) +
    `<p style="margin-top:6px">Next: Sunday · or <button class="btn light" data-act="weekly" style="margin:0;padding:6px 12px">Run now (≈ $2)</button></p></div>`;
  if (!notes.length && !qSource) html = `<div class="card"><p>Nothing needs you today. That's a feature.</p></div>` + html;
  view(html);
}

async function screenBriefs() {
  frame({ title: "Briefs", sub: "Weekly briefs, inquiries and alerts", tab: "briefs" });
  await loadAll();
  const items = S.issues.filter((i) => ["brief", "note", "inquiry", "dossier", "primer", "eval", "memory"].includes(kind(i)));
  const KL = { brief: "📰 Weekly brief", note: "⚡ Alert", inquiry: "🔎 Inquiry", dossier: "📚 Year in review", primer: "📄 Primer", eval: "🧪 Blind comparison", memory: "🧠 Memory" };
  if (!items.length) return view(briefSegs("#briefs") + `<div class="empty">No briefs yet. The first weekly brief arrives on Sunday, or run one from Today.</div>`);
  view(briefSegs("#briefs") + items.map((i) => `<a class="card" href="#read/${i.number}"><div class="list-item"><div>
      <div class="kicker">${KL[kind(i)]}${labels(i).includes("saved") ? " · ★" : ""} · ${fmtDate(i.created_at)}</div>
      <h2>${esc(i.title.replace(/^⚡\s*/, ""))}</h2></div>${i.comments ? `<span class="pill grey">${i.comments} 💬</span>` : ""}</div></a>`).join(""));
}

async function screenRead(n, wantReply) {
  await loadAll();
  const i = S.issues.find((x) => x.number === +n) || (await gh(`${R()}/issues/${n}`));
  const k = kind(i);
  frame({ title: i.title.replace(/^⚡\s*/, ""), small: true, sub: `${fmtDate(i.created_at)} · ${k === "brief" ? "weekly brief" : k === "note" ? "alert" : k}`, back: k === "ask" ? "#ask" : "#briefs", tab: k === "ask" ? "ask" : "briefs" });
  const saved = labels(i).includes("saved");
  S.shareText = plainText(i.body); S.shareTitle = i.title;
  view(`<button class="btn light" data-act="save" data-n="${i.number}" data-on="${saved ? 1 : 0}" style="margin:0 0 10px">${saved ? "★ Saved" : "☆ Save to library"}</button>
    <button class="btn${k === "primer" ? "" : " light"}" data-act="share" style="margin:0 0 10px">↗ Share as text</button>
    ${k === "failed" && i.state === "open" ? `<button class="btn light" data-act="checked" data-n="${i.number}" style="margin:0 0 10px">✓ Checked: close this</button>` : ""}
    <div class="card md">${md(i.body)}</div><div id="conv"></div>`);
  await renderConversation(i.number, false);
  composer(i.number, wantReply ? "Your answer…" : "Reply, ask, or challenge this…");
  if (wantReply) $("#msg").focus();
}

// Markdown to plain text for sharing in a message or email: no symbols, links written out, app footer removed.
function plainText(body) {
  return String(body || "").split(/\n---\n<sub>/)[0]
    .replace(/<details>[\s\S]*?<\/details>/g, "").replace(/<[^>]+>/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s*/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|\s)\*([^*\n]+)\*/g, "$1$2")
    .replace(/^[ \t]*[-*][ \t]+/gm, "• ").replace(/\n{3,}/g, "\n\n").trim();
}

async function renderConversation(n, force) {
  const cs = await comments(n, force);
  const box = $("#conv"); if (!box) return;
  box.innerHTML = cs.map((c) => isBot(c.user) ? `<div class="card md">${md(c.body)}</div>` : `<div class="bubble-me">${esc(c.body)}</div>`).join("") +
    (S.waiting === n ? `<div class="card thinking"><i></i> Researching… usually 1–3 minutes. You can leave this screen.</div>` : "");
  document.querySelector("main").classList.add("withcomposer");
}

function composer(n, placeholder = "Ask anything…", chips = false) {
  const c = document.createElement("div"); c.className = "composer";
  c.innerHTML = (chips ? `<div class="chips">${[["", "Ask"], ["/deep ", "Deep dive"], ["/idea ", "Test my idea"], ["/find ", "Find"]]
      .map(([p, l], ix) => `<button class="chip${ix ? "" : " on"}" data-prefix="${p}">${l}</button>`).join("")}</div>` : "") +
    `<div class="box"><textarea id="msg" rows="1" placeholder="${esc(placeholder)}"></textarea><button class="send" id="send" aria-label="Send">⬆︎</button></div>`;
  $("#view").appendChild(c);
  const ta = $("#msg");
  ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; });
  c.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => { c.querySelectorAll(".chip").forEach((x) => x.classList.remove("on")); b.classList.add("on"); ta.focus(); }));
  $("#send").addEventListener("click", async () => {
    const text = ta.value.trim(); if (!text) return;
    const prefix = (c.querySelector(".chip.on") || {}).dataset?.prefix || "";
    $("#send").disabled = true;
    try {
      if (n) { await postComment(n, prefix + text); ta.value = ""; startWaiting(n); }
      else {
        const issue = await gh(`${R()}/issues`, { method: "POST", body: JSON.stringify({ title: text.slice(0, 80), body: prefix + text, labels: ["ask"] }) });
        S.issues = null; ta.value = ""; S.waiting = issue.number; location.hash = `#ask/${issue.number}`;
      }
    } catch (e) { toast(e.message, 5000); } finally { $("#send") && ($("#send").disabled = false); }
  });
}

function startWaiting(n) {
  S.waiting = n; renderConversation(n, false);
  const before = (S.comments[n] || []).filter((c) => isBot(c.user)).length;
  let tries = 0;
  clearInterval(S.poll);
  S.poll = setInterval(async () => {
    tries++;
    try {
      const cs = await comments(n, true);
      if (cs.filter((c) => isBot(c.user)).length > before || tries > 45) {
        clearInterval(S.poll); S.waiting = null;
        if (tries > 45) toast("Still working. Check back in a few minutes.");
      }
      if (location.hash.includes(String(n))) renderConversation(n, false);
    } catch (e) { clearInterval(S.poll); S.waiting = null; }
  }, 8000);
}

async function screenAsk(query) {
  frame({ title: "Consult", sub: "Questions, deep dives, or test your own idea", tab: "ask" });
  await loadAll();
  const convs = S.issues.filter((i) => kind(i) === "ask");
  view((convs.length ? convs.slice(0, 30).map((i) => `<a class="card" href="#ask/${i.number}"><div class="list-item"><div><div class="kicker">${fmtDate(i.created_at)}${i.state === "closed" ? " · closed" : ""}</div>
      <p>${esc(i.title)}</p></div><span class="pill grey">${i.comments} 💬</span></div></a>`).join("")
    : `<div class="empty">Ask anything below. Try: “What's the strongest case that ML-KEM-768 is also at risk?” or tap <b>Test my idea</b>.</div>`));
  document.querySelector("main").classList.add("withcomposer");
  composer(null, "Ask anything…", true);
  const about = new URLSearchParams(query || "").get("about");  // arriving from "Consult on this" elsewhere in the app
  if (about) { const ta = $("#msg"); ta.value = about; ta.dispatchEvent(new Event("input")); ta.focus(); ta.setSelectionRange(about.length, about.length); }
}

async function screenAskThread(n) {
  await loadAll(true);
  const i = S.issues.find((x) => x.number === +n) || (await gh(`${R()}/issues/${n}`));
  frame({ title: i.title, small: true, sub: fmtDate(i.created_at), back: "#ask", tab: "ask" });
  const saved = labels(i).includes("saved");
  view(`<button class="btn light" data-act="save" data-n="${i.number}" data-on="${saved ? 1 : 0}" style="margin:0 0 10px">${saved ? "★ Saved" : "☆ Save to library"}</button>
    <div class="bubble-me">${esc(i.body || i.title)}</div><div id="conv"></div>`);
  await renderConversation(i.number, true);
  if (S.waiting === i.number) startWaiting(i.number);
  composer(i.number, "Follow up…");
}

// ----- threads -----
const counts = (m) => {
  const a = m.assumptions || [], e = m.expectations || [], today = new Date().toISOString().slice(0, 10);
  return { sup: a.filter((x) => x.status === "supported").length, con: a.filter((x) => x.status === "contested").length,
           unt: a.filter((x) => x.status === "untested").length, pend: e.filter((x) => x.status === "pending").length,
           overdue: e.filter((x) => x.status === "pending" && String(x.by) < today).length,
           bad: e.filter((x) => ["missed", "contradicted"].includes(x.status)).length, met: e.filter((x) => x.status === "met").length,
           props: (m.proposed_changes || []).length };
};
const shortQ = (q) => q.length > 110 ? q.slice(0, 108) + "…" : q;

async function screenThreads() {
  await loadAll();
  const ms = S.threads || [];
  const need = ms.filter((m) => { const c = counts(m); return c.props || c.overdue; }).length;
  frame({ title: "Assessments", sub: `${ms.length} thread models${need ? ` · ${need} need you` : ""}`, tab: "threads" });
  if (!ms.length) return view(threadSegs("#threads") + `<div class="empty">No thread models yet.</div>`);
  const order = [...ms].sort((a, b) => { const ca = counts(a), cb = counts(b); return (cb.props + cb.overdue) - (ca.props + ca.overdue) || a.id - b.id; });
  view(threadSegs("#threads") + order.map((m) => { const c = counts(m);
    const badge = c.props ? `<span class="pill red">${c.props} proposal${c.props > 1 ? "s" : ""}</span>` : c.overdue ? `<span class="pill amber">${c.overdue} overdue</span>` : c.met ? `<span class="pill green">${c.met} met</span>` : "";
    return `<a class="card" href="#thread/${m.id}"><div class="row"><span class="kicker" style="margin:0">Thread ${m.id}</span>${badge}</div>
      <h2 style="margin-top:6px">${esc(shortQ(m.question))}</h2>
      <div class="row"><span><span class="dot d-sup"></span>${c.sup} &nbsp;<span class="dot d-con"></span>${c.con} &nbsp;<span class="dot d-unt"></span>${c.unt} <span class="muted">assumptions</span></span><span class="muted">${c.pend} pending</span></div></a>`; }).join(""));
}

function diagram(links) {
  if (!links || !links.length) return "";
  const nodes = [], idx = {};
  const add = (n) => { if (!(n in idx)) { idx[n] = nodes.length; nodes.push(n); } };
  links.forEach((l) => { add(l.cause); add(l.effect); });
  const level = nodes.map(() => 0);
  for (let pass = 0; pass < nodes.length; pass++) links.forEach((l) => { const a = idx[l.cause], b = idx[l.effect]; if (a !== b && level[b] <= level[a] && level[a] < nodes.length) level[b] = level[a] + 1; });
  const maxL = Math.min(Math.max(...level), 3); level.forEach((v, i) => (level[i] = Math.min(v, maxL)));
  const cols = maxL + 1, W = 340, gap = 18, bw = (W - gap * (cols - 1)) / cols, cpl = Math.max(10, Math.floor(bw / 6.4));
  const wrap = (t) => { const words = t.replace(/\s*\(V\d+[^)]*\)/g, "").split(/\s+/), lines = []; let cur = "";
    words.forEach((w) => { if ((cur + " " + w).trim().length > cpl) { lines.push(cur.trim()); cur = w; } else cur += " " + w; }); lines.push(cur.trim());
    return lines.slice(0, 3).map((l, i, a) => (i === 2 && lines.length > 3 ? l.slice(0, cpl - 1) + "…" : l)); };
  const colRows = {}; const pos = nodes.map((n, i) => { const c = level[i]; colRows[c] = (colRows[c] || 0) + 1; return { c, r: colRows[c] - 1, lines: wrap(n) }; });
  const bh = 48, vgap = 14, H = Math.max(...Object.values(colRows)) * (bh + vgap) + 10;
  pos.forEach((p) => { const n = colRows[p.c], top = (H - n * (bh + vgap)) / 2; p.x = p.c * (bw + gap); p.y = top + p.r * (bh + vgap) + vgap / 2; });
  const fill = ["#e4edfb", "#fff1d6", "#fde4e2", "#1c1c1e"];
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" role="img"><defs><marker id="ar" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8z" fill="#55555c"/></marker></defs>`;
  links.forEach((l) => { const a = pos[idx[l.cause]], b = pos[idx[l.effect]]; if (a === b) return;
    const sw = { strong: 3, moderate: 2, weak: 1.2 }[l.strength] || 1.5, dash = l.confidence === "low" ? ` stroke-dasharray="5 4"` : "";
    let d; if (b.c > a.c) d = `M${a.x + bw},${a.y + bh / 2} C${a.x + bw + gap},${a.y + bh / 2} ${b.x - gap},${b.y + bh / 2} ${b.x - 2},${b.y + bh / 2}`;
    else { const y1 = a.y + bh / 2, y2 = b.y + bh / 2, x = Math.max(a.x, b.x) + bw; d = `M${a.x + bw},${y1} C${x + 22},${y1} ${x + 22},${y2} ${b.x + bw + 2},${y2}`; }
    s += `<path d="${d}" fill="none" stroke="#55555c" stroke-width="${sw}"${dash} marker-end="url(#ar)" opacity=".8"/>`; });
  pos.forEach((p, i) => { const f = p.c === maxL && maxL > 0 ? fill[3] : fill[Math.min(p.c, 2)], tc = f === "#1c1c1e" ? "#fff" : "#1c1c1e";
    s += `<rect x="${p.x}" y="${p.y}" width="${bw}" height="${bh}" rx="9" fill="${f}"/>`;
    const y0 = p.y + bh / 2 - (p.lines.length - 1) * 6.5 + 4;
    p.lines.forEach((ln, j) => { s += `<text x="${p.x + bw / 2}" y="${y0 + j * 13}" text-anchor="middle" font-size="11" fill="${tc}">${esc(ln)}</text>`; }); });
  return s + `</svg><p class="muted" style="margin-top:6px">Thicker = stronger link · dashed = low confidence</p>`;
}

async function threadIssue(tid, create) {
  await loadAll();
  const t = S.issues.find((i) => kind(i) === "thread" && i.title === `Thread ${tid}`);
  if (t || !create) return t ? t.number : null;
  const c = await gh(`${R()}/issues`, { method: "POST", body: JSON.stringify({ title: `Thread ${tid}`, body: `/thread ${tid}`, labels: ["thread"] }) });
  S.issues = null; return c.number;
}

async function screenThread(tid) {
  await loadAll();
  const m = (S.threads || []).find((x) => x.id === +tid);
  if (!m) return view(`<div class="empty">Thread ${esc(tid)} not found.</div>`);
  frame({ title: `Thread ${m.id}`, sub: shortQ(m.question), small: true, back: "#threads", tab: "threads" });
  const st = { supported: "d-sup", contested: "d-con", untested: "d-unt" };
  const es = { pending: "⏳", met: "✅", missed: "❌", contradicted: "⚠️" };
  const today = new Date().toISOString().slice(0, 10);
  let h = `<details class="card"><summary style="list-style:none"><span style="font-size:15px">${esc(firstPara(m.summary, 260))}</span> <span class="muted">Read more ›</span></summary><div class="md" style="margin-top:8px">${md(m.summary)}</div></details>`;
  const pr = (S.issues || []).find((i) => kind(i) === "primer" && i.title.startsWith(`Primer — Thread ${m.id}:`));
  h += `<div style="margin:0 0 10px"><button class="btn" data-act="primer" data-t="${m.id}">📄 ${pr ? "Write a fresh primer" : "Write a primer to share"} (≈ $0.50)</button>` +
    (pr ? `<a class="btn light" href="#read/${pr.number}">Open primer from ${fmtDate(pr.created_at)}</a>` : "") +
    `<p class="muted" style="margin:4px 2px 0">A one-page introduction to this thread for a non-expert.</p></div>`;
  if (m.proposed_changes?.length) {
    const note = m.proposal_note || {};
    const one = (p) => {
      // stored as "[kind] ref: plain sentence. Change: exact edit"
      const mm = String(p.change || "").match(/^\[(\w+)\]\s*([^:]{1,12}):\s*([\s\S]*)$/);
      const rest = mm ? mm[3] : String(p.change || "");
      const cut = rest.indexOf(" Change: ");
      const plain = cut > 0 ? rest.slice(0, cut) : rest, tech = cut > 0 ? rest.slice(cut + 9) : "";
      return `<div style="margin:10px 0"><b>${esc(plain)}</b>` + (p.reason ? `<div class="muted" style="margin-top:3px">${esc(p.reason)}</div>` : "") +
        (tech ? `<details style="margin-top:4px"><summary class="muted">Exact change${mm ? ` (${esc(mm[2])}, ${esc(mm[1])})` : ""}</summary><div class="muted" style="margin-top:4px">${esc(tech)}</div></details>` : "") + `</div>`;
    };
    h += `<div class="card alert"><div class="kicker">${m.proposed_changes.length} proposed changes awaiting you</div>` +
      (note.summary ? `<p style="margin:8px 0 12px"><b>In short.</b> ${esc(note.summary)}</p>` : "") +
      m.proposed_changes.map(one).join("") +
      (note.issue ? `<p><a href="#read/${note.issue}">Read the full reasoning and sources ›</a></p>` : "") +
      `<button class="btn" data-act="accept" data-t="${m.id}">Accept all</button><button class="btn light" data-act="focus-correct">Change something</button></div>`;
  }
  if (m.links?.length) h += `<div class="card" style="padding:12px">${diagram(m.links)}</div>`;
  h += `<div class="card"><div class="kicker">Assumptions</div>` + (m.assumptions || []).map((a) => `<details style="margin:6px 0"><summary style="list-style:none"><span class="dot ${st[a.status] || ""}"></span> ${esc(a.statement)} <span class="muted">· ${a.status}</span></summary>
      <div class="muted" style="margin:4px 0 0 14px">${(a.evidence || []).map(esc).join("<br>") || "No evidence listed"}</div></details>`).join("") + `</div>`;
  h += `<div class="card"><div class="kicker">Expectations</div>` + (m.expectations || []).map((e) => `<div style="margin:8px 0"><div class="row"><span>${esc(e.statement)}</span><b>${Math.round(100 * e.probability)}%</b></div>
      <div class="muted">${es[e.status] || ""} ${e.status} · by ${esc(e.by)}${e.status === "pending" && String(e.by) < today ? ' · <b style="color:#a3261b">overdue</b>' : ""}</div></div>`).join("") + `</div>`;
  if (m.variables?.length) h += `<div class="card"><div class="kicker">Key variables</div>` + m.variables.map((v) => `<p style="margin:6px 0"><b>${esc(v.name)}</b><br><span class="muted">${esc(v.current)} · trend: ${esc(v.trend)}</span></p>`).join("") + `</div>`;
  if (m.links?.length) h += `<div class="card"><div class="kicker">Causal links</div>` + m.links.map((l) => `<p style="margin:6px 0"><b>${esc(l.cause)} → ${esc(l.effect)}</b><br><span class="muted">${esc(l.mechanism)} (${l.strength}, ${l.confidence} confidence)</span></p>`).join("") + `</div>`;
  if (m.signposts?.length) h += `<div class="card"><div class="kicker">Signposts</div><ul style="padding-left:18px">${m.signposts.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>`;
  if (m.owner_judgments?.length) h += `<div class="card"><div class="kicker">Your judgments</div>${m.owner_judgments.map((j) => `<p class="muted">${esc(j.date)}: ${esc(j.text)}</p>`).join("")}</div>`;
  h += `<div class="card dark"><b>✏️ Correct this model</b><p style="color:#ddd;font-size:14px;margin:4px 0 8px">Your judgment is recorded and used from now on. Plain English: “A1 should be supported because…”, “raise E2 to 80%”.</p>
      <textarea class="field" id="correct" placeholder="Your correction…" style="color:#1c1c1e"></textarea><button class="btn light" data-act="correct" data-t="${m.id}">Send correction (≈ $0.20)</button></div>
      <div id="conv"></div>`;
  if (m.changelog?.length) h += `<details class="card"><summary class="kicker" style="margin:0">Changelog</summary>${m.changelog.slice(-15).reverse().map((c) => `<p class="muted" style="margin:4px 0">${esc(c.date)}: ${esc(c.change)}</p>`).join("")}</details>`;
  view(h);
  const n = await threadIssue(m.id, false);
  if (n) { S.threadIssue = n; await renderConversation(n, true); document.querySelector("main").classList.remove("withcomposer"); }
}

// ----- you -----
async function screenYou() {
  frame({ title: "You", sub: "Budget, health and settings", tab: "you" });
  await loadAll();
  const st = S.status || {}, b = st.budget || {};
  const pct = (s, c) => Math.max(0, Math.min(100, 100 * (c - s) / c));
  let h = `<div class="card"><div class="kicker">💰 This month</div><div class="row"><span style="font-size:26px;font-weight:700">${money((b.user_spent || 0) + (b.scheduled_spent || 0))}</span><span class="muted">of $${b.cap || 30}</span></div>
    <p class="muted" style="margin-top:8px">Your research reserve</p><div class="bar"><i style="width:${pct(b.user_spent || 0, b.user_cap || 12)}%;background:#2e9b55"></i></div><div class="muted">${money((b.user_cap || 12) - (b.user_spent || 0))} of $${b.user_cap || 12} left</div>
    <p class="muted" style="margin-top:8px">Scheduled jobs</p><div class="bar"><i style="width:${pct(b.scheduled_spent || 0, b.scheduled_cap || 15)}%;background:#1e4fa3"></i></div><div class="muted">${money((b.scheduled_cap || 15) - (b.scheduled_spent || 0))} of $${b.scheduled_cap || 15} left</div></div>`;
  const jobs = st.jobs || {};
  h += `<div class="card"><div class="kicker">🩺 Health</div>` + ["daily", "weekly", "health"].map((j) => { const x = jobs[j];
      return `<p>${x ? (x.last_ok ? "✅" : "❌") : "⏳"} ${j}: ${x && x.last_success ? ago(x.last_success) : "not yet"}</p>`; }).join("") +
    ((st.unreachable || []).length ? `<p>⚠️ ${(st.unreachable || []).length} feeds blocked · covered by weekly search</p>` : "") +
    (S.issues || []).filter((i) => kind(i) === "failed" && i.state === "open").slice(0, 5).map((i) => `<p>⚠️ <a href="#read/${i.number}">${esc(i.title)}</a></p>`).join("") +
    (st.generated_at ? `<p class="muted">status as of ${ago(st.generated_at)}</p>` : "") + `</div>`;
  const favs = (st.sources || []).filter((x) => x.tier === "favorite").length, secs = (st.sources || []).filter((x) => x.tier === "second").length;
  h += `<a class="card" href="#sources" style="display:block"><div class="row"><span><div class="kicker" style="margin:0">📚 Sources</div><p style="margin-top:4px">${favs} favorites · ${secs} second favorites</p></span><span class="muted">Manage ›</span></div></a>`;
  h += `<a class="card link" href="#people">What each source and expert has contributed, and how well the app can reach them ›</a>`;
  const ex = st.exploration || {};
  h += `<div class="card"><div class="kicker">🧭 Exploration slot</div><p class="muted">${ex.found ? `${ex.used} of ${ex.found} finds from outside your usual sources made it into a brief (${Math.round(100 * (ex.rate || 0))}%) over ${ex.weeks} week${ex.weeks > 1 ? "s" : ""}.` : "Starts with the next weekly brief."}</p></div>`;
  h += `<div class="card"><div class="kicker">Actions</div><button class="btn" data-act="weekly">Run weekly brief now (≈ $2)</button>
    <a class="btn light" target="_blank" rel="noopener" href="https://github.com/${repo()}/blob/main/01-profile.md">Edit my profile</a>
    <a class="btn light" target="_blank" rel="noopener" href="https://github.com/${repo()}/blob/main/config/feeds.yaml">Edit sources</a>
    <a class="btn light" target="_blank" rel="noopener" href="https://github.com/${repo()}/issues">Open in GitHub</a></div>`;
  h += `<div class="card"><div class="kicker">⚙️ Settings</div><p class="muted">Repository</p><p>${esc(repo())}</p>
    <button class="btn light" data-act="signout">Remove key from this phone</button></div><p class="muted" style="text-align:center">App version ${APP_V}</p>`;
  view(h);
}

function screenSetup(err) {
  frame({ title: "Welcome", sub: "One-time setup · about 3 minutes", tab: "" });
  view(`<div class="card"><div class="kicker">Step 1 · create a key on GitHub</div>
    <p>Open the link below, sign in, and create a <b>fine-grained token</b>:</p>
    <ul style="padding-left:18px;margin:8px 0"><li>Name: <b>Intel app</b> · Expiration: 1 year</li><li>Repository access: <b>Only select repositories</b> → <b>${esc(DEFAULT_REPO.split("/")[1])}</b></li>
    <li>Permissions → Repository: <b>Contents: Read-only</b> and <b>Issues: Read and write</b></li><li>To upload PDFs from this phone, choose <b>Contents: Read and write</b> instead</li></ul>
    <a class="btn" target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new">Create key on GitHub</a></div>
    <div class="card"><div class="kicker">Step 2 · paste it here</div>
    <input type="password" id="tok" placeholder="github_pat_…" autocomplete="off">
    <p class="muted" style="margin-top:8px">Stored only on this phone. It can only touch that one repository.</p>
    <details style="margin-top:8px"><summary class="muted">Different repository?</summary><input type="text" id="rep" value="${esc(repo())}"></details>
    ${err ? `<p style="color:#a3261b;margin-top:8px">${esc(err)}</p>` : ""}
    <button class="btn" data-act="save-token">Connect</button></div>
    <div class="card"><div class="kicker">Step 3 · add to home screen</div><p><b>iPhone:</b> Share ⬆︎ → Add to Home Screen.<br><b>Android:</b> ⋮ menu → Add to Home screen / Install app.</p></div>`);
}

// ---------- actions ----------
document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act;
  try {
    if (act === "dismiss") { const d = JSON.parse(localStorage.getItem("intel.dismissed") || "[]"); d.push(+el.dataset.n); localStorage.setItem("intel.dismissed", JSON.stringify(d)); route(); }
    if (act === "weekly") { if (!confirm("Run the weekly brief now? It costs about $1.50–3 from the scheduled budget and takes 5–10 minutes.")) return;
      el.disabled = true; await postComment(await healthIssue(), "/weekly"); toast("Weekly brief started. It will appear in Briefs in 5–10 minutes.", 4500); }
    if (act === "accept") { el.disabled = true; const n = await threadIssue(el.dataset.t, true); await postComment(n, `/update ${el.dataset.t} accept`); toast("Sent. The model updates in about a minute."); startWaiting(n); }
    if (act === "focus-correct") $("#correct").focus();
    if (act === "checked") { el.disabled = true; await gh(`${R()}/issues/${el.dataset.n}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
      const i = (S.issues || []).find((x) => x.number === +el.dataset.n); if (i) i.state = "closed"; toast("Closed."); location.hash = "#you"; }
    if (act === "primer") { el.disabled = true; const n = await threadIssue(el.dataset.t, true); await postComment(n, `/primer ${el.dataset.t}`); toast("Sent. The primer arrives in Briefs in about two minutes."); startWaiting(n); }
    if (act === "share") {
      const text = S.shareText || "";
      if (navigator.share) { try { await navigator.share({ title: S.shareTitle || "", text }); } catch (_) { /* cancelled */ } }
      else if (navigator.clipboard) { await navigator.clipboard.writeText(text); toast("Copied. Paste it into a message or email."); }
      else toast("Sharing is not available in this browser.");
    }
    if (act === "correct") { const t = $("#correct").value.trim(); if (!t) return toast("Write your correction first.");
      el.disabled = true; const n = await threadIssue(el.dataset.t, true); await postComment(n, `/update ${el.dataset.t} ${t}`); $("#correct").value = ""; toast("Sent. The model updates in about a minute."); startWaiting(n); }
    if (act === "signout") { if (confirm("Remove the key from this phone?")) { localStorage.removeItem("intel.token"); localStorage.removeItem("intel.cache"); location.hash = ""; route(); } }
    if (act === "save-token") { const t = $("#tok").value.trim(), r = ($("#rep")?.value || DEFAULT_REPO).trim();
      if (!t) return; localStorage.setItem("intel.token", t); localStorage.setItem("intel.repo", r);
      try { await gh(`/repos/${r}`); toast("Connected ✓"); location.hash = "#today"; route(); }
      catch (e) { localStorage.removeItem("intel.token"); screenSetup("That key didn't work: " + e.message); } }
  } catch (e) { toast(e.message, 5000); el.disabled = false; }
});

// ---------- router ----------
async function route() {
  clearInterval(S.poll);
  document.querySelector("main").classList.remove("withcomposer");
  if (!token()) return screenSetup();
  const [path, query] = (location.hash.slice(1) || "understanding").split("?");
  const [name, arg] = path.split("/");
  try {
    if (typeof EXTRA_ROUTES !== "undefined" && EXTRA_ROUTES[name]) await EXTRA_ROUTES[name](arg, query);
    else if (name === "today") { await screenToday(); $("#view").insertAdjacentHTML("afterbegin", briefSegs("#today")); }
    else if (name === "briefs") await screenBriefs();
    else if (name === "read") await screenRead(arg, (query || "").includes("reply"));
    else if (name === "threads") await screenThreads();
    else if (name === "thread") await screenThread(arg);
    else if (name === "ask" && arg) await screenAskThread(arg);
    else if (name === "ask") await screenAsk(query);
    else if (name === "you") await screenYou();
    else await EXTRA_ROUTES.understanding();
  } catch (e) {
    view(`<div class="card"><p>${esc(e.message)}</p><button class="btn" data-act="retry">Try again</button></div>`);
    $("[data-act=retry]").addEventListener("click", () => route());
  }
}
window.addEventListener("hashchange", route);
$("#refresh").addEventListener("click", async () => { S.loadedAt = 0; await loadAll(true).catch((e) => toast(e.message)); route(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - S.loadedAt > 120000 && token()) { S.loadedAt = 0; route(); } });

// ---------- self-update ----------
// Phones keep an installed web app (and its files) in memory for a long time. On start, on return to
// the app, and on the refresh button, ask the server which version is current; if it is newer, drop
// the stored copies and reload under a new address so nothing stale is reused.
const APP_V = "18";
async function checkVersion() {
  try {
    const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
    const v = String((await r.json()).v || "");
    if (!v || v === APP_V || new URLSearchParams(location.search).get("v") === v) return;
    if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    location.replace(location.pathname + "?v=" + encodeURIComponent(v) + location.hash);
  } catch (_) { /* offline: keep what we have */ }
}
checkVersion();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkVersion(); });
$("#refresh").addEventListener("click", checkVersion);

// instant start from cache, then refresh
try { const c = JSON.parse(localStorage.getItem("intel.cache") || "null"); if (c) { S.issues = c.issues; S.status = c.status; S.threads = c.threads; S.loadedAt = 0; } } catch (_) {}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
route();
