// Investigation page. Loads saved runs from the API and renders one at a time.
// Every figure shown comes from the run's report or query results.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Money is stored and computed in integer cents; dollars are display only.
  const usd = (cents) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (cents) => (cents > 0 ? "+" : cents < 0 ? "−" : "±") + usd(Math.abs(cents));
  const cents = (n) => n.toLocaleString("en-US") + "¢";
  const src = (id) => `<a class="src" href="#${esc(id)}" title="Produced by query ${esc(id)}">${esc(id)}</a>`;
  const short = (label) => String(label).replace(/\s+\d{4}$/, "");
  const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

  const EXAMPLES = [
    "Why did net sales drop from August to September 2026?",
    "Which customers ordered in August but not in September?",
    "Did the number of orders or the average order size change from August to September?",
    "Who were the top customers by net sales in September 2026?",
  ];
  let current = null;
  let followMode = false; // true while the question box asks a follow-up to the open run
  let runs = [];

  async function api(path, options) {
    const res = await fetch(path, options);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.detail || `Request failed (${res.status})`);
    return body;
  }

  function banner(text, kind) {
    $("banner").hidden = !text;
    $("banner").className = "banner " + (kind || "");
    $("banner").textContent = text || "";
    // Short confirmations clear themselves; errors stay until the next action.
    clearTimeout(banner.t);
    if (kind === "info" && /deleted|copied/i.test(text)) banner.t = setTimeout(() => banner(""), 3000);
  }

  // One question box serves both buttons: a new question, or a follow-up to the open run.
  function showCommand(open, follow = false) {
    followMode = open && follow;
    $("command").hidden = !open;
    $("followup-btn").classList.toggle("on", followMode);
    $("chips").hidden = followMode;
    $("ask-submit").classList.toggle("icon-submit", followMode);
    $("ask-submit").setAttribute("aria-label", followMode ? "Send follow-up" : "Ask");
    $("ask-submit").innerHTML = followMode
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 5v7a3 3 0 0 1-3 3H6"/><path d="M10 11l-4 4 4 4"/></svg>'
      : "Ask";
    $("question").placeholder = followMode ? "" : EXAMPLES[0];
    if (open) $("question").value = followMode ? "" : (current ? current.question : "");
    rotateSuggestions();
    if (open) {
      $("question").focus();
    }
  }

  // ---------- sidebar ----------

  async function refreshRail() {
    runs = await api("/api/runs");
    drawRail();
    return runs;
  }

  const MODE_HELP = {
    LIVE: "Answered by the model",
    REPLAY: "A re-check of a saved answer",
    SIMULATED: "Scripted demo with hand-written model responses",
  };

  // Questions only. Follow-ups sit under the answer they came from. Re-checks stay out of the list
  // (they repeat their answer) unless one is open. Scripted demos go in their own group.
  function drawRail() {
    const q = $("jump").value.trim().toLowerCase();
    const parentOf = (r) => r.parent_id || r.replay_of;
    const shown = (r) => !r.replay_of || (current && r.id === current.id);
    const children = (id) => runs.filter((r) => parentOf(r) === id && shown(r));
    const pins = pinned();
    const item = (r, depth) => `<div class="rail-row ${current && r.id === current.id ? "active" : ""} ${depth ? "child" : ""}">
        <a class="rail-item" href="#run=${r.id}" title="${MODE_HELP[r.mode] || ""}"><span class="rail-q">${r.replay_of ? "Re-check · " : ""}${esc(r.question)}</span></a>
        <span class="rail-actions">
          ${depth ? "" : `<button type="button" class="rail-act ${pins.has(r.id) ? "on" : ""}" data-pin="${r.id}" title="${pins.has(r.id) ? "Unpin" : "Pin to the top"}" aria-label="${pins.has(r.id) ? "Unpin" : "Pin"}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l-.5 4 2.5 2.5H4L6.5 6zM8 8.5V14"/></svg></button>`}
          <button type="button" class="rail-act" data-del="${r.id}" title="Delete" aria-label="Delete"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg></button>
        </span></div>`
      + children(r.id).map((c) => item(c, depth + 1)).join("");
    const top = runs.filter((r) => !parentOf(r) || !runs.some((p) => p.id === parentOf(r)));
    const pinnedTop = top.filter((r) => pins.has(r.id)), rest = top.filter((r) => !pins.has(r.id));
    const html = q
      ? runs.filter((r) => shown(r) && r.question.toLowerCase().includes(q)).map((r) => item(r, 0)).join("")
      : (pinnedTop.length ? `<div class="rail-group first">Pinned</div>` + pinnedTop.map((r) => item(r, 0)).join("") + `<div class="rail-group">Recent</div>` : "")
        + rest.filter((r) => r.mode !== "SIMULATED").map((r) => item(r, 0)).join("")
        + (top.some((r) => r.mode === "SIMULATED")
          ? `<div class="rail-group">Scripted demos</div>` + rest.filter((r) => r.mode === "SIMULATED").map((r) => item(r, 0)).join("") : "");
    $("rail-list").innerHTML = html || `<div class="rail-mode" style="padding:8px">${q ? "No match." : "No saved investigations yet."}</div>`;
  }

  // Pins are kept in this browser. Delete removes the saved file, after a confirmation.
  const pinned = () => new Set(JSON.parse(localStorage.getItem("lucent-pins") || "[]"));
  $("rail-list").addEventListener("click", async (e) => {
    const pin = e.target.closest("[data-pin]"), del = e.target.closest("[data-del]");
    if (pin) {
      const p = pinned(), id = pin.dataset.pin;
      p.has(id) ? p.delete(id) : p.add(id);
      localStorage.setItem("lucent-pins", JSON.stringify([...p]));
      return drawRail();
    }
    if (del) {
      const r = runs.find((x) => x.id === del.dataset.del);
      if (!r) return;
      try {
        await api(`/api/runs/${r.id}`, { method: "DELETE" });
      } catch (err) { return banner(err.message, "error"); }
      const wasOpen = current && current.id === r.id;
      await refreshRail();
      if (wasOpen) location.hash = runs.length ? `run=${landing().id}` : "new";
      banner("Investigation deleted.", "info");
    }
  });

  // The first answer to show: the newest one the model gave, not a re-check or a scripted demo.
  const landing = () => (runs.find((r) => r.mode === "LIVE" && !r.replay_of && !r.parent_id) || runs[0]);

  // ---------- data flow ----------

  async function open(id) {
    current = await api(`/api/runs/${encodeURIComponent(id)}`);
    render(current);
    refreshRail();
  }

  // A short greeting, typed out in the middle of the new-question page. It fits the time of day.
  const NAME = "Hardik";
  const GREETINGS = [
    [5, ["Good morning, %", "Morning, %. Let's see what moved", "Fresh numbers, %?"]],
    [12, ["Good afternoon, %", "Afternoon, %. Where did the money go?", "Let's follow the sales, %"]],
    [17, ["Good evening, %", "Evening, %. Time to check the growth", "Wrapping up the month, %?"]],
    [22, ["Late night numbers, %?", "Still digging, %?", "Night shift on the ledger, %"]],
  ];
  let greetJob = 0;
  function typeGreeting() {
    const h = new Date().getHours();
    const set = (GREETINGS.slice().reverse().find(([from]) => h >= from) || GREETINGS[3])[1];
    const text = set[Math.floor(Math.random() * set.length)].replace("%", NAME);
    const el = $("splash-text"), run = ++greetJob;
    $("splash").hidden = false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = text; return; }
    el.textContent = "";
    let i = 0;
    const step = () => { if (run !== greetJob) return; el.textContent = text.slice(0, ++i); if (i < text.length) setTimeout(step, 24 + Math.random() * 18); };
    setTimeout(step, 250);
  }

  function showEmpty() {
    current = null;
    $("investigation").hidden = true;
    $("meta-row").hidden = true;
    $("stop-note").hidden = true;
    // The new-question page is just the question box, sitting low on the page like a chat box.
    $("headline").textContent = "";
    $("top").classList.add("empty-page");
    typeGreeting();
    $("asked").hidden = true;
    $("run-head").classList.add("no-rule");
    for (const id of ["followup-btn", "export-menu"]) $(id).hidden = true;
    showCommand(true);
  }

  async function ask(question, parentId, button) {
    // While the model works, a small ring of squares lights up in turn instead of a message.
    banner("");
    // On the new-question page it takes the greeting's place, so the box stays put.
    const blank = $("top").classList.contains("empty-page");
    (blank ? $("splash") : $("banner")).after($("loader"));
    $("splash").classList.toggle("busy", blank);
    $("loader").hidden = false;
    button.disabled = true;
    try {
      const run = await api("/api/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, parent_id: parentId }) });
      banner("");
      location.hash = `run=${run.id}`;
    } catch (e) {
      banner(e.message, "error");
    } finally {
      $("loader").hidden = true;
      $("splash").classList.remove("busy");
      button.disabled = false;
    }
  }

  // ---------- rendering ----------

  function render(run) {
    const report = run.report;
    const periods = report ? report.periods : [];
    // Periods in date order. A total that spans other listed periods (a quarter next to its months)
    // is left out of the comparison, so the chart shows the months themselves.
    const inside = (p, q) => p !== q && q.start <= p.start && (q.end_exclusive || "") >= (p.end_exclusive || "");
    const seq = periods.filter((q) => periods.filter((p) => inside(p, q)).length < 2).slice().sort((x, y) => (x.start < y.start ? -1 : 1));
    const two = seq.length >= 2 ? seq : null;

    $("investigation").hidden = false;
    $("meta-row").hidden = false;
    for (const id of ["followup-btn", "export-menu"]) $(id).hidden = false;
    showCommand(false);
    $("question").value = run.question;

    // Highlight the first money phrase of the headline, e.g. "fell $95.00".
    // The question that was asked, above its answer. A follow-up also names the question it follows.
    $("asked").textContent = run.question;
    $("asked").hidden = false;
    if (run.parent_id) {
      const known = runs.find((r) => r.id === run.parent_id);
      (known ? Promise.resolve(known) : api(`/api/runs/${encodeURIComponent(run.parent_id)}`)).then((parent) => {
        if (current && current.id === run.id && parent) $("asked").textContent = `${parent.question}  →  ${run.question}`;
      }).catch(() => {});
    }
    // Keep the headline to the high-level change: details in brackets are left to the chart.
    const plain = report ? report.headline.replace(/\s*\([^)]*\)/g, "") : "No report was produced.";
    const headline = esc(plain);
    $("headline").classList.remove("long"); // every answer at the same size
    const finalHtml = markHeadline(headline, aboutSales(run));
    typeHeadline(run.id, plain, finalHtml);
    $("mode-badge").textContent = run.mode;
    $("mode-badge").className = "badge " + run.mode;
    // The badge alone labels the run; the explanation shows on hover.
    $("mode-badge").title = {
      LIVE: "Answered by the model, saved " + run.created_at.slice(0, 10),
      REPLAY: "Saved model responses, queries rerun on the data",
      SIMULATED: "Demo run with hand-written model responses",
    }[run.mode] || "";
    // The status badge only shows when something needs attention.
    $("status-badge").hidden = run.status === "complete";
    $("status-badge").textContent = { complete_with_warnings: "Check warnings", incomplete: "Incomplete", failed: "Failed" }[run.status] || run.status;
    $("status-badge").className = "badge status-" + run.status;
    $("answer-meta").textContent = `${run.model_config.model} · effort ${run.model_config.effort} · ${run.created_at.replace("T", " ").slice(0, 16)} UTC`
      + (run.parent_id ? " · follow-up" : "") + (run.replay_of ? ` · replay of ${run.replay_of}` : "");
    const stopped = run.status === "incomplete" || run.status === "failed";
    $("stop-note").hidden = !stopped;
    $("stop-note").textContent = stopped ? `The investigation stopped before it finished (${run.stop_reason}). The queries that ran are shown below.` : "";

    // Sales figures and the month-to-month sales chart show when the question is about sales.
    // Every answer gets a chart: when there is no month-to-month comparison to draw (a question
    // about one month, or not about sales), it charts the query result the answer rests on.
    const sales = aboutSales(run);
    renderStrip(run, sales ? periods : [], two);
    renderChart(report, sales ? two : null);
    renderBreakdown(report, sales ? two : null);
    renderAnswerData(run, report, !!(sales && two));
    renderFacts(report);
    renderEvidence(run);

    $("export-md").href = `/api/runs/${run.id}/export.md`;
    $("export-json").href = `/api/runs/${run.id}/export.json`;
    $("export-csv").href = `/api/runs/${run.id}/export.csv`;
  }

  // Colour the one part of the answer that matters most: red when it went down, green when it
  // went up, blue when the answer is neither (such as "None").
  const DOWN = /\b(fell|fall|falling|dropped|drop|declined|decline|decreased|lower|lost|less|down)\b/i;
  const UP = /\b(rose|rise|rising|grew|growth|increased|increase|higher|gained|more)\b/i;
  function markHeadline(html, sales = true) {
    const AMT = "\\$[\\d,]+(?:\\.\\d{2})?";
    const marks = [];
    const tone = (txt, before) => {
      txt = txt.replace(/\b(more|less|fewer) than\b/gi, "");   // "more than one refund" is a count, not a change
      const d = DOWN.test(txt) ? -1 : UP.test(txt) ? 1 : 0;
      return d === 0 ? null : (d < 0) !== /refund/i.test(before) ? "down" : "up";  // more refunds is bad news
    };
    // A direct answer first ("None:", "Yes:") is the key word.
    const lead = html.match(/^([^:,;.$]{1,30}):/);
    if (lead) marks.push([0, lead[1].length, tone(lead[1], "") || "key"]);
    // Each clause: every "fell $X" / "rose only $X" gets its colour; otherwise its first amount takes
    // the clause's direction (or the sentence's). "from $X to $Y" details stay plain.
    // "$115.00, up from $15.00": the figure before "up from" or "down from" is the one that moved.
    for (const m of html.matchAll(new RegExp(`(${AMT})([^$;]{0,40}?),?\\s+(up|down) from \\$`, "gi"))) {
      const sentenceStart = html.lastIndexOf(";", m.index) + 1;
      const k = tone(m[3] === "up" ? "rose" : "fell", html.slice(sentenceStart, m.index));
      marks.push([m.index, m[1].length, k]);
    }
    let sentence = null, at = 0;
    for (const clause of html.split(/(?<=[,;])/)) {
      if (/^\s*(up|down) from\b/i.test(clause)) { at += clause.length; continue; }
      const verbs = [...clause.matchAll(new RegExp(`\\b(fell|dropped|declined|decreased|down|rose|grew|increased|up)\\s+(?:only\\s+|by\\s+)?${AMT}`, "gi"))];
      let from = 0;
      for (const v of verbs) {
        const k = tone(v[1], clause.slice(from, v.index));   // only the words for this figure
        marks.push([at + v.index, v[0].length, k]); sentence = sentence || k;
        from = v.index + v[0].length;
      }
      if (!verbs.length && !/\bfrom\s+\$[\d,.]+.*?\bto\s+\$/.test(clause)) {
        const m = clause.match(new RegExp(AMT));
        const k = tone(clause, clause) || sentence;
        if (m && k) { marks.push([at + m.index, m[0].length, k]); sentence = sentence || k; }
      }
      at += clause.length;
    }
    if (!marks.length) {
      // With no rise or fall, a stated total is the answer; otherwise the first figure is.
      const tot = html.match(new RegExp(`\\b(?:total|overall)\\b(?: of| was| is|:)?\\s+(${AMT})`, "i"));
      if (tot) { const i = tot.index + tot[0].length - tot[1].length; return html.slice(0, i) + `<span class="accent key">${tot[1]}</span>` + html.slice(i + tot[1].length); }
      // A question about counts (orders, customers) keys on the first count; a sales question on the first amount.
      const NUM = /(?<![\w.$-])(?!(?:19|20)\d\d\b)\d[\d,]*(?:\.\d+)?%?(?![\w-])/;
      const m = sales ? html.match(new RegExp(AMT)) || html.match(NUM) : html.match(NUM) || html.match(new RegExp(AMT));
      if (m) marks.push([m.index, m[0].length, "key"]);
    } else {
      // The answer's own figure comes first. If it moved neither way, it is still the key figure.
      const first = html.match(new RegExp(AMT));
      const before = first ? html.slice(0, first.index) : "";
      if (first && marks.every(([i]) => i > first.index) && !/\bfrom\s*$/i.test(before) && !/\bfrom\s+\$[\d,.]+\s+to\s+$/.test(html.slice(0, first.index)))
        marks.push([first.index, first[0].length, "key"]);
    }
    return marks.sort((x, y) => y[0] - x[0]).reduce((h, [i, n, k]) =>
      h.slice(0, i) + `<span class="accent ${k}">${h.slice(i, i + n)}</span>` + h.slice(i + n), html);
  }

  // ---------- chart formats ----------
  // Every chart can be shown as bars, a pie or a table. The choice is remembered in this browser
  // and applies to every investigation. Bars, faint until pointed at, are the default.
  let VIEW = localStorage.getItem("lucent-view") || "bars";
  const PALETTE = ["var(--sky)", "var(--pink)", "var(--peach)", "var(--butter)", "#C9B6F2", "#A8E0C8"];
  const viewSwitch = () => `<div class="view-switch" role="group" aria-label="Chart format">${["bars", "pie", "table"].map((v) =>
    `<button type="button" data-view="${v}" class="${v === VIEW ? "on" : ""}" aria-pressed="${v === VIEW}">${cap(v)}</button>`).join("")}</div>`;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]");
    if (!b || b.dataset.view === VIEW || !current) return;
    VIEW = b.dataset.view; localStorage.setItem("lucent-view", VIEW);
    const open = [...document.querySelectorAll("#investigation details[open]")].map((d) => d.id).filter(Boolean);
    render(current);
    open.forEach((id) => { if ($(id)) $(id).open = true; });
  });
  // A ring of slices. A slice is faint until it is the one picked; pass -1 to show them all.
  function donut(slices, sel) {
    const total = slices.reduce((t, x) => t + Math.max(x.v, 0), 0) || 1, r = 80, C = 2 * Math.PI * r;
    let off = 0;
    return `<svg class="donut" viewBox="0 0 220 220" role="img" aria-label="${esc(slices.map((x) => x.name).join(", "))}">
      <circle cx="110" cy="110" r="${r}" fill="none" stroke="var(--rule)" stroke-width="34"/>
      ${slices.map((x, i) => { const len = (Math.max(x.v, 0) / total) * C, html = `<circle class="arc ${sel < 0 || i === sel ? "on" : ""}" data-i="${x.i ?? i}" cx="110" cy="110" r="${r}" fill="none"
        stroke="${x.color}" stroke-width="34" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 110 110)"/>`; off += len; return html; }).join("")}
    </svg>`;
  }
  // Draws a pie only when its slices change (key); otherwise only lights up the picked slice,
  // so pointing at it never redraws or restarts its animation.
  function paintPie(slot, key, slices, sel) {
    if (slot.dataset.key !== String(key)) { slot.innerHTML = donut(slices(), sel); slot.dataset.key = key; slot.classList.toggle("again", !!slot.dataset.drawn); slot.dataset.drawn = 1; }
    if (sel >= 0) slot.querySelectorAll(".arc").forEach((a, i) => a.classList.toggle("on", i === sel));
  }
  const chips = (names, sel) => `<div class="chips">${names.map((n, i) => `<button type="button" class="chip ${i === sel ? "on" : ""}" data-i="${i}">${n}</button>`).join("")}</div>`;
  // Pointing at any part with data-i shows it; clicking keeps it; leaving goes back to the kept one.
  function pickable(box, first, show) {
    let sel = first;
    box.onmouseover = (e) => { const x = e.target.closest("[data-i]"); if (x) show(+x.dataset.i); };
    box.onmouseleave = () => show(sel);
    box.onclick = (e) => { const x = e.target.closest("[data-i]"); if (x) { sel = +x.dataset.i; show(sel); } };
    show(sel);
  }

  const SALES = /\b(sales|net|gross|refunds?|revenue)\b/i;
  const parentCache = {};
  // "Which order…", "Which customers…", "Which refunds…": the answer is about particular records,
  // so it gets a chart of those records, not the month-by-month sales figures.
  const RECORDS = /\bwhich\s+(orders?|customers?(?!\s+segments?)|refunds?)\b/i;
  function aboutSales(run) {
    if (RECORDS.test(run.question)) return false;
    if (SALES.test(run.question)) return true;
    // A follow-up such as "Break that down by segment" keeps the subject of the question it follows.
    if (!run.parent_id || !/\b(break|split|by|segment|per)\b/i.test(run.question)) return false;
    const parent = runs.find((r) => r.id === run.parent_id) || parentCache[run.parent_id];
    // A sales breakdown carries the breakdown block even before its parent is known.
    return parent ? SALES.test(parent.question) : !!(run.report && run.report.breakdown && run.report.breakdown.rows.length);
  }

  // Questions that are not about sales get a chart of the query result their answer rests on
  // (the query the first finding cites). It shows one figure at a time: the bars are buttons,
  // hovering or clicking one brings it forward and names it above the chart. It opens on the
  // figure the question asks about. When the result has several number columns, a toggle
  // switches the chart between them.
  const words = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const MONTHS = { jan: "Jan", feb: "Feb", mar: "Mar", apr: "Apr", may: "May", jun: "Jun", jul: "Jul", aug: "Aug", sep: "Sep", oct: "Oct", nov: "Nov", dec: "Dec" };
  const nice = (c) => cap(words(c.replace(/_(cents|dollars|usd)$/i, "")).flatMap((w) => (w === "aov" ? ["avg", "order", "value"] : [w])).map((w) => MONTHS[w] || (w === "not" ? "but not" : w)).join(" "));
  // Short column names the model often uses, spelled out so they match the question's words.
  const ALIAS = { aov: ["average", "order", "value"], avg: ["average"], pct: ["percent"], amt: ["amount"], qty: ["quantity"], rev: ["revenue"] };
  // Money columns: cents when the name says so or is a known order or refund amount; dollars when it says dollars.
  const CENTS = /(_cents$|^(aov|avg_order(_value)?|average_order_value|(min|max|avg|average)_(order|refund)(_value|_amount)?)$)/i;
  const DOLLARS = /(_dollars|_usd)$/i;
  function relevance(name, question) {
    const q = words(question), hits = words(name).flatMap((t) => ALIAS[t] || [t]).map((t) => q.findIndex((w) => w === t || (t.length >= 3 && w.startsWith(t))));
    const found = hits.filter((h) => h >= 0);
    return found.length + (found.every((h, k) => !k || h > found[k - 1]) ? 0.5 : 0);
  }
  // A total listed beside its parts (a quarter next to its months, an "All" or "Total" row) is not one more bar.
  const TOTALROW = /^(q[1-4]\b|total\b|overall\b|all\b)/i;
  function renderAnswerData(run, report, sales) {
    const box = $("answer-data");
    // The query the findings cite first, in their order; failing that, any query that returned numbers.
    // Rank and id columns are positions, not figures, so they are never charted.
    const RANKISH = /(^|_)(rnk|rank|row|id)$/i;
    const numCols = (a) => a.columns.map((c, i) => i).filter((i) => typeof a.rows[0][i] === "number" && !RANKISH.test(a.columns[i]));
    const ok = (run.attempts || []).filter((a) => a.status === "ok" && a.rows && a.rows.length && numCols(a).length);
    const cited = [...new Set(((report && report.facts) || []).map((f) => f.source_query))];
    const q = sales ? null : cited.map((id) => ok.find((a) => a.id === id)).find(Boolean) || ok[ok.length - 1];
    // A chart where every value is zero says nothing, so it is left out.
    // A dollars column that repeats a cents column is the same figure twice, so only one is kept.
    const base = (c) => c.replace(/_(cents|dollars|usd)$/i, "");
    const all = q ? numCols(q).filter((i) => !(DOLLARS.test(q.columns[i]) && numCols(q).some((j) => j !== i && base(q.columns[j]) === base(q.columns[i])))) : [];
    let nums = q && q.rows.some((r) => all.some((i) => r[i])) ? all : [];
    box.hidden = !nums.length;
    if (!nums.length) { box.innerHTML = ""; return; }
    const one = q.rows.length === 1;
    if (one && nums.some((i) => CENTS.test(q.columns[i]) || DOLLARS.test(q.columns[i])))
      nums = nums.filter((i) => CENTS.test(q.columns[i]) || DOLLARS.test(q.columns[i]));
    // One row holding both figures and their change ("aug_avg", "sep_avg", "avg_change"): chart the figures.
    const CHANGE = /(^|_)(change|diff|delta|effect)(_|$)/i;
    if (one && nums.some((i) => !CHANGE.test(q.columns[i]))) nums = nums.filter((i) => !CHANGE.test(q.columns[i]));
    const t = q.columns.findIndex((c, i) => typeof q.rows[0][i] !== "number");
    // Open on the number the question names; with no match, on money (a _cents column).
    const score = (i) => relevance(q.columns[i], run.question) + (CENTS.test(q.columns[i]) || DOLLARS.test(q.columns[i]) ? 0.25 : 0);
    // At most five measures to switch between: the ones closest to the question, in the query's order.
    if (nums.length > 5) { const top = nums.slice().sort((x, y) => score(y) - score(x)).slice(0, 5); nums = nums.filter((i) => top.includes(i)); }
    let measure = nums.reduce((b, i) => (score(i) > score(b) ? i : b), nums[0]);
    const items = () => one
      ? nums.map((i) => ({ name: nice(q.columns[i]), col: q.columns[i], v: q.rows[0][i] }))
      : q.rows.filter((r) => !(t >= 0 && TOTALROW.test(String(r[t])) && q.rows.length > 2)).slice(0, 12).map((r) => ({ name: t >= 0 ? String(r[t]) : "", col: q.columns[measure], v: r[measure] }));
    let list = items();
    const best = () => one
      ? list.reduce((b, it, k) => (relevance(it.col, run.question) > relevance(list[b].col, run.question) ? k : b), 0)
      : list.reduce((b, it, k) => (it.v > list[b].v ? k : b), 0);
    let sel = best();
    const fmt = (it) => (CENTS.test(it.col) ? usd(Math.round(it.v)) : DOLLARS.test(it.col) ? usd(Math.round(it.v * 100)) : esc(it.v.toLocaleString()));
    const draw = () => {
      const max = Math.max(...list.map((it) => it.v), 1);
      if (VIEW === "table") {
        box.innerHTML = `<div class="chart-tools">${viewSwitch()}</div><div class="table-wrap"><table><thead><tr>${q.columns.map((c) => `<th>${esc(nice(c))}</th>`).join("")}</tr></thead>
          <tbody>${q.rows.map((r) => `<tr>${r.map((v, i) => `<td>${cell(q.columns[i], v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="footnote">Source ${src(q.id)}</p>`;
        box.onmouseover = box.onmouseleave = box.onclick = null;
        return;
      }
      // A ring must add up. When one figure is the sum of the others (an order and what was refunded
      // and what remains), the ring shows the parts and the whole is named under it.
      let whole = null;
      if (VIEW === "pie" && one && list.length >= 3) {
        whole = list.find((w) => Math.abs(list.reduce((t, it) => t + (it === w ? 0 : it.v), 0) - w.v) <= 1) || null;
        if (whole) { list = list.filter((it) => it !== whole); sel = Math.min(sel, list.length - 1); }
      }
      box.innerHTML = `<div class="chart-tools">${viewSwitch()}</div><div class="ichart">
        <div class="pick"><span class="pick-name" id="pick-name"></span><span class="pick-val" id="pick-val"></span>${src(q.id)}</div>
        ${!one && nums.length > 1 ? `<div class="seg ichart-measure">${nums.map((i) => `<button type="button" data-m="${i}" class="month ${i === measure ? "start" : ""}">${esc(nice(q.columns[i]))}</button>`).join("")}</div>` : ""}
        ${VIEW === "pie"
          ? `<div class="pie-wrap" id="pie-slot"></div>${chips(list.map((it) => esc(it.name)), sel)}${whole ? `<p class="footnote">Together: ${esc(whole.name)} ${fmt(whole)}</p>` : ""}`
          : `<div class="ibars">${list.map((it, k) => `<button type="button" class="ibar" data-i="${k}" title="${esc(it.name)}: ${fmt(it)}">
          <span class="ibar-track"><span class="ibar-fill" style="--h:${(it.v / max) * 100}%"></span></span>
          <span class="ibar-name">${esc(it.name)}</span></button>`).join("")}</div>`}</div>`;
      pickable(box, sel, (k) => { show(k); });
    };
    const show = (k) => {
      box.querySelectorAll(".ibar, .chip").forEach((b) => b.classList.toggle("on", +b.dataset.i === k));
      if ($("pie-slot")) paintPie($("pie-slot"), "all", () => list.map((it, i) => ({ name: it.name, v: it.v, color: PALETTE[i % PALETTE.length] })), k);
      $("pick-name").textContent = list[k].name;
      $("pick-val").innerHTML = fmt(list[k]);
    };
    box.addEventListener("click", (e) => {
      const m = e.target.closest("[data-m]");
      if (m) { measure = +m.dataset.m; list = items(); sel = best(); draw(); }
    });
    draw();
  }

  // The three figures above a sales chart belong to one month: whichever bar is under the pointer,
  // or the one last clicked. Each figure is compared with the month before it.
  function drawStrip(cur, prev, who) {
    const money = (label, key, badWhenUp) => {
      const delta = prev ? cur[key] - prev[key] : null;
      const cls = delta === null || delta === 0 ? "flat" : (delta > 0) === badWhenUp ? "down" : "up";
      return `<div class="kpi">
        <div class="kpi-label">${label}${src(cur.source_query)}</div>
        <div class="kpi-pair"><span class="kpi-value" title="${cents(cur[key])}">${usd(cur[key])}</span>${delta === null ? "" : `<span class="delta ${cls}">${signed(delta)}</span>`}</div>
        <div class="kpi-caption">${who ? esc(who) + " · " : ""}${esc(cur.label)}${prev ? `, ${delta > 0 ? "up from" : delta < 0 ? "down from" : "same as"} ${usd(prev[key])} in ${esc(short(prev.label))}` : ""}</div>
      </div>`;
    };
    $("kpis").innerHTML = money("Gross sales", "gross_cents", false) + money("Refunds", "refunds_cents", true) + money("Net sales", "net_cents", false);
  }
  function renderStrip(run, periods, two) {
    // With no figures there is nothing to show: hide the empty bands and their dividers.
    $("kpis").hidden = !periods.length;
    $("run-head").classList.toggle("no-rule", !periods.length);
    if (periods.length) drawStrip(two ? two.at(-1) : periods[0], two ? two.at(-2) : null, "");
  }

  // The sales chart works like every other answer chart: bars grow in, stay faint until the pointer
  // is over them, and the figures above follow the bar. Each bar is a month's gross sales, net
  // below and refunds on top. A breakdown question (such as "break that down by segment") gets
  // a pair of bars per group. It opens on the latest month, or on the group that changed most.
  const asksForBreakdown = (report) => {
    const bd = report && report.breakdown;
    return !!(bd && bd.rows.length && (current.parent_id || current.question.toLowerCase().includes(bd.dimension.toLowerCase())));
  };
  function renderChart(report, two) {
    $("bridge").parentElement.hidden = !two;
    $("story").hidden = !two;
    if (!two) return;
    $("bridge-title").hidden = true;
    const seq = two;
    let groups;
    if (asksForBreakdown(report)) {
      const bd = report.breakdown;
      const pick = (g, p) => bd.rows.find((r) => r.group === g && r.period_label === p.label) || { gross_cents: 0, refunds_cents: 0, net_cents: 0 };
      const name = (g) => (bd.dimension === "segment" ? `${cap(g)} customers` : cap(g));
      groups = [...new Set(bd.rows.map((r) => r.group))].map((g) => ({ name: name(g),
        bars: seq.map((p) => ({ ...pick(g, p), label: p.label, source_query: bd.source_query })) }))
        .sort((x, y) => Math.abs(y.bars.at(-1).net_cents - y.bars[0].net_cents) - Math.abs(x.bars.at(-1).net_cents - x.bars[0].net_cents));
    } else groups = [{ name: "", bars: seq }];
    const items = groups.flatMap((g) => g.bars.map((bar, k) => ({ who: g.name, cur: bar, prev: k ? g.bars[k - 1] : null })));
    const max = Math.max(...items.map((it) => it.cur.gross_cents), 1);
    const first = groups[0].bars.length - 1;
    const name = (it) => esc((it.who ? it.who.replace(/ customers$/, "") + " · " : "") + short(it.cur.label));
    if (VIEW === "table") {
      $("bridge").innerHTML = `<div class="chart-tools">${viewSwitch()}</div><div class="table-wrap"><table><thead><tr>${groups[0].name ? "<th>Group</th>" : ""}<th>Month</th><th>Gross</th><th>Refunds</th><th>Net</th></tr></thead>
        <tbody>${items.map((it) => `<tr>${it.who ? `<td>${esc(it.who)}</td>` : ""}<td>${esc(it.cur.label)}</td><td>${usd(it.cur.gross_cents)}</td><td>${usd(it.cur.refunds_cents)}</td><td>${usd(it.cur.net_cents)}</td></tr>`).join("")}</tbody></table></div>`;
      $("bridge").onmouseover = $("bridge").onmouseleave = $("bridge").onclick = null;
      drawStrip(items[first].cur, items[first].prev, items[first].who);
      return;
    }
    if (VIEW === "pie") {
      // One ring for the month picked: how its gross sales split into net sales and refunds.
      $("bridge").innerHTML = `<div class="chart-tools">${viewSwitch()}</div><div class="ichart"><div class="pie-wrap" id="sales-pie"></div>${chips(items.map(name), first)}</div>
        <div class="chart-key"><span><i style="background:#9BC7FD"></i>Net sales</span><span><i style="background:#FEB7C8"></i>Refunds</span><span class="key-note">Whole ring = gross sales</span></div>`;
      pickable($("bridge"), first, (k) => {
        $("bridge").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", +x.dataset.i === k));
        paintPie($("sales-pie"), k, () => [{ name: "Net sales", v: items[k].cur.net_cents, color: "var(--sky)" }, { name: "Refunds", v: items[k].cur.refunds_cents, color: "var(--pink)" }].map((x) => ({ ...x, i: k })), -1);
        drawStrip(items[k].cur, items[k].prev, items[k].who);
      });
      return;
    }
    let n = 0;
    $("bridge").innerHTML = `<div class="chart-tools">${viewSwitch()}</div><div class="ibar-groups">${groups.map((g) => `<div class="ibar-group">
        <div class="ibars">${g.bars.map((bar) => { const k = n++, gross = bar.gross_cents || 1;
          return `<button type="button" class="ibar" data-i="${k}" aria-label="${esc((g.name ? g.name + ", " : "") + bar.label)}">
            <span class="ibar-track"><span class="ibar-fill stack" style="--h:${(bar.gross_cents / max) * 100}%">
              <span class="ref" style="height:${(bar.refunds_cents / gross) * 100}%"></span><span class="net"></span></span></span>
            <span class="ibar-name">${esc(short(bar.label))}</span></button>`; }).join("")}</div>
        ${g.name ? `<div class="ibar-group-name">${esc(g.name)}</div>` : ""}</div>`).join("")}</div>
      <div class="chart-key"><span><i style="background:#9BC7FD"></i>Net sales</span><span><i style="background:#FEB7C8"></i>Refunds</span><span class="key-note">Full bar = gross sales</span></div>`;
    pickable($("bridge"), first, (k) => {
      $("bridge").querySelectorAll(".ibar").forEach((x) => x.classList.toggle("on", +x.dataset.i === k));
      drawStrip(items[k].cur, items[k].prev, items[k].who);
    });
  }

  function renderBreakdown(report, two) {
    const bd = report && report.breakdown;
    const show = bd && bd.rows.length && two;
    $("segment-fold").hidden = !show;
    if (!show) return;
    // Folded by default; open when the question itself asks for this breakdown.
    $("segment-fold").open = false;
    // The same two periods the figures above compare: the latest and the one before it.
    const a = two.at(-2), b = two.at(-1);
    const groups = [...new Set(bd.rows.map((r) => r.group))];
    const pick = (g, p) => bd.rows.find((r) => r.group === g && r.period_label === p.label) || { gross_cents: 0, refunds_cents: 0, net_cents: 0 };
    const rows = groups.map((g) => {
      const x = pick(g, a), y = pick(g, b);
      return { group: g, netA: x.net_cents, netB: y.net_cents, dG: y.gross_cents - x.gross_cents, dR: y.refunds_cents - x.refunds_cents, dN: y.net_cents - x.net_cents };
    }).sort((p, q) => Math.abs(q.dN) - Math.abs(p.dN));
    const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
    const totalChange = b.net_cents - a.net_cents;
    const moved = rows.reduce((t, r) => t + Math.abs(r.dN), 0) || 1;

    // One line: the biggest group's part of the change. When the groups moved in opposite
    // directions a "part of" the total means nothing, so each group's own move is named instead.
    const grp = (g) => (bd.dimension === "segment" ? cap(g) + " customers" : cap(g));
    const sameWay = totalChange !== 0 && rows.every((r) => r.dN === 0 || Math.sign(r.dN) === Math.sign(totalChange));
    const line = sameWay
      ? `${esc(grp(rows[0].group))} account for ${usd(Math.abs(rows[0].dN))} of the ${usd(Math.abs(totalChange))} ${totalChange < 0 ? "drop" : "rise"}`
      : rows.filter((r) => r.dN).slice(0, 2).map((r, k) => `${esc(k ? grp(r.group).toLowerCase() : grp(r.group))} ${r.dN < 0 ? "fell" : "rose"} ${usd(Math.abs(r.dN))}`).join(", ");
    $("segment-title").innerHTML = `By ${esc(bd.dimension)}` + (line ? ` <span class="fold-sub">· ${line}</span>` : "");
    // One long bar split by each group's share of the change; pointing at a part names it above.
    const share = (r) => Math.abs(r.dN) / moved;
    const who = (r) => (bd.dimension === "segment" ? `${cap(r.group)} customers` : cap(r.group));
    const word = totalChange < 0 ? "drop" : "change";
    $("map").hidden = VIEW === "table";
    $("segments").hidden = VIEW !== "table";
    $("map").innerHTML = `<div class="chart-tools">${viewSwitch()}</div><div class="ichart">
        <div class="pick"><span class="pick-name" id="seg-name"></span><span class="pick-val" id="seg-val"></span><span class="pick-sub" id="seg-sub"></span></div>
        ${VIEW === "pie" ? `<div class="pie-wrap" id="seg-pie"></div>`
          : `<div class="share-bar">${rows.map((r, i) => `<span class="share-part" data-i="${i}" style="flex:${Math.max(share(r), 0.02)};background:${PALETTE[i % PALETTE.length]}"></span>`).join("")}</div>`}
        ${chips(rows.map((r, i) => `<i class="dot" style="background:${PALETTE[i % PALETTE.length]}"></i>${esc(cap(r.group))} ${Math.round(share(r) * 100)}%`), 0)}
      </div>`;
    if (VIEW !== "table") pickable($("map"), 0, (k) => {
      $("map").querySelectorAll(".share-part, .chip").forEach((x) => x.classList.toggle("on", +x.dataset.i === k));
      if ($("seg-pie")) paintPie($("seg-pie"), "all", () => rows.map((r, i) => ({ name: who(r), v: Math.abs(r.dN), color: PALETTE[i % PALETTE.length] })), k);
      const r = rows[k];
      $("seg-name").textContent = who(r);
      $("seg-val").innerHTML = `<span class="${r.dN < 0 ? "down" : r.dN > 0 ? "up" : ""}">${signed(r.dN)}</span>`;
      $("seg-sub").textContent = `${Math.round(share(r) * 100)}% of the ${word} · refunds ${signed(r.dR)} · gross ${signed(r.dG)}`;
    });

    const tr = (r, total) => `<tr class="${total ? "total" : ""}"><td>${esc(cap(r.group))}</td><td>${usd(r.netA)}</td><td>${usd(r.netB)}</td>
      <td>${signed(r.dG)}</td><td class="${r.dR > 0 ? "down" : ""}">${signed(r.dR)}</td><td class="${r.dN < 0 ? "down" : ""}">${signed(r.dN)}</td></tr>`;
    $("segments").innerHTML = `<table><thead><tr><th>${esc(bd.dimension)}</th><th>Net ${esc(short(a.label))}</th><th>Net ${esc(short(b.label))}</th><th>Δ Gross</th><th>Δ Refunds</th><th>Δ Net</th></tr></thead>
      <tbody>${rows.map((r) => tr(r)).join("")}${tr({ group: "Total", netA: sum("netA"), netB: sum("netB"), dG: sum("dG"), dR: sum("dR"), dN: sum("dN") }, true)}</tbody></table>`;
    const ok = sum("netA") === a.net_cents && sum("netB") === b.net_cents;
    $("segment-note").innerHTML = (ok ? "" : "These totals do not match the period figures above. ") + "Source " + src(bd.source_query);
    if (VIEW === "table") $("segments").insertAdjacentHTML("afterbegin", `<div class="chart-tools">${viewSwitch()}</div>`);
  }

  function renderFacts(report) {
    $("facts-card").hidden = !report;
    if (!report) return;
    $("facts-sub").textContent = `· ${report.facts.length} from the data, ${report.missing_evidence.length} the data can't answer`;
    $("facts").innerHTML = report.facts.map((f) => `<li>${esc(f.text)}${src(f.source_query)}</li>`).join("");
    $("gaps").innerHTML = report.missing_evidence.map((g) => `<li>${esc(g)}</li>`).join("") || "<li>None stated.</li>";
    $("assumptions").innerHTML = report.assumptions.map((g) => `<li>${esc(g)}</li>`).join("") || "<li>None stated.</li>";
    $("assumptions-title").textContent = `Assumptions (${report.assumptions.length})`;
  }

  // Query results keep their raw values; columns holding cents are shown as dollars.
  const isCents = (col) => /cents/i.test(col) || CENTS.test(col);
  const cell = (col, v) => typeof v !== "number" ? esc(v)
    : isCents(col) ? `<span title="${v.toLocaleString("en-US")} cents">${usd(Math.round(v))}</span>`
    : DOLLARS.test(col) ? usd(Math.round(v * 100)) : v.toLocaleString("en-US");

  function summaryText(run) {
    const r = run.report;
    return [r.headline, "", "What the data shows:", ...r.facts.map((f) => `- ${f.text}`), "",
      "What it can't tell us:", ...r.missing_evidence.map((m) => `- ${m}`), "",
      `Source: Lucent investigation ${run.id} (${run.mode}), ${run.attempts.length} read-only queries. Net sales = gross sales - refunds; refunds count in the month issued.`].join("\n");
  }

  // The first time an investigation is opened in this browser, its headline types out behind a
  // blinking cursor and the rest of the page fades in after it. Later visits show it at once.
  let typing = 0;
  // In the follow-up box, suggested follow-ups take turns in the empty field: the old one drops
  // and fades, the next rises into its place. Tab puts the one showing into the box.
  const FOLLOW_UPS = [
    "Break that down by customer segment.",
    "Which orders did the September refunds come from?",
    "Which customers had refunds in September?",
    "Did the number of orders change, or the average order size?",
    "How much of September's refunds were on August orders?",
  ];
  let suggestAt = 0, suggestTimer = null;
  function rotateSuggestions() {
    clearTimeout(suggestTimer);
    const box = $("suggest"), show = () => followMode && !$("command").hidden && !$("question").value;
    box.hidden = !show();
    if (!followMode) return;
    $("suggest-text").textContent = FOLLOW_UPS[suggestAt % FOLLOW_UPS.length];
    // Each suggestion stays long enough to read: a base pause plus time per character.
    const dwell = (text) => 1600 + text.length * 60;
    const next = () => {
      suggestTimer = setTimeout(step, dwell($("suggest-text").textContent));
    };
    const step = () => {
      if (!show()) { box.hidden = true; next(); return; }
      box.hidden = false;
      const t = $("suggest-text");
      t.classList.add("out");
      setTimeout(() => {
        suggestAt++;
        t.textContent = FOLLOW_UPS[suggestAt % FOLLOW_UPS.length];
        t.classList.remove("out"); t.classList.add("in");
        requestAnimationFrame(() => requestAnimationFrame(() => t.classList.remove("in")));
        next();
      }, 180);
    };
    next();
  }
  $("question").addEventListener("input", () => { $("suggest").hidden = !followMode || !!$("question").value; });
  $("question").addEventListener("keydown", (e) => {
    if (e.key === "Tab" && followMode && !$("question").value && !$("suggest").hidden) {
      e.preventDefault();
      $("question").value = $("suggest-text").textContent;
      $("suggest").hidden = true;
    }
  });

  function typeHeadline(id, text, finalHtml) {
    const seen = new Set(JSON.parse(localStorage.getItem("lucent-seen") || "[]"));
    const job = ++typing;
    const done = () => { $("headline").innerHTML = finalHtml; $("top").classList.remove("intro"); };
    if (seen.has(id) || matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    localStorage.setItem("lucent-seen", JSON.stringify([...seen, id]));
    $("top").classList.add("intro");
    const step = Math.max(1, Math.round(text.length / 45)); // under a second, however long the headline
    let i = 0;
    (function tick() {
      if (job !== typing) return;
      i = Math.min(text.length, i + step);
      $("headline").innerHTML = esc(text.slice(0, i)) + `<span class="caret"></span>`;
      if (i < text.length) setTimeout(tick, 16);
      else setTimeout(() => { if (job === typing) done(); }, 200);
    })();
  }

  function renderEvidence(run) {
    const failed = run.attempts.filter((a) => a.status !== "ok").length;
    $("evidence-title").textContent = "How we got this";
    $("attempts").innerHTML = Array.from({ length: run.max_attempts }, (_, i) => `<span class="pip ${run.attempts[i] ? run.attempts[i].status : ""}"></span>`).join("")
      + `<span style="margin-left:6px">${run.attempts.length} ${run.attempts.length === 1 ? "query" : "queries"} used, limit ${run.max_attempts}${failed ? ` · ${failed} failed` : ""}</span>`;
    $("evidence").innerHTML = run.attempts.map((a) => `
      <details class="attempt" id="${esc(a.id)}">
        <summary><span class="attempt-id">${esc(a.id)}</span><span>${esc(a.purpose)}</span><span class="muted ms">${a.row_count} ${a.row_count === 1 ? "row" : "rows"}${a.truncated ? " (cut at the limit)" : ""}</span><span class="pill ${a.status}">${a.status}</span></summary>
        <div class="attempt-body">
          <pre class="sql">${esc(a.sql)}</pre>
          ${a.error ? `<div class="err">Error: ${esc(a.error)}</div>` : a.rows.length ? `<div class="table-wrap"><table><thead><tr>${a.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${a.rows.map((r) => `<tr>${r.map((v, i) => `<td>${cell(a.columns[i], v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${a.columns.some((c, i) => (isCents(c) || DOLLARS.test(c)) && a.rows.some((r) => typeof r[i] === "number"))
            ? `<p class="footnote">Amounts shown in dollars. The database stores cents; hover a figure to see them.</p>`
            : a.rows.some((r) => r.some((v) => typeof v === "number")) ? `<p class="footnote">Figures as the query returned them. Money in this database is stored in cents.</p>` : ""}` : `<div class="muted">No rows matched.</div>`}
        </div>
      </details>`).join("") || `<p class="muted">No queries ran.</p>`;

    const passed = run.checks.filter((c) => c.passed).length;
    $("checks-title").textContent = `Report checks (${passed} of ${run.checks.length} passed)`;
    $("checks").innerHTML = run.checks.map((c) => `<li><span class="pill ${c.passed ? "ok" : "rejected"}">${c.passed ? "pass" : "fail"}</span>${esc(c.check)}${c.detail ? ` <span class="muted">(${esc(c.detail)})</span>` : ""}</li>`).join("");
    $("definitions").innerHTML = run.definitions.map((x) => `<li>${esc(x)}</li>`).join("");
    $("data-checks").innerHTML = run.data_checks.map((c) => `<li>${c.passed ? "Pass" : "FAIL"}: ${esc(c.check)}</li>`).join("");
  }

  // ---------- events ----------

  $("chips").innerHTML = EXAMPLES.map((q) => `<button type="button" class="chip">${esc(q)}</button>`).join("");
  $("chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) $("question").value = chip.textContent;
  });
  $("ask-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("question").value.trim();
    if (q) ask(q, followMode && current ? current.id : null, e.submitter);
  });
  $("followup-btn").addEventListener("click", () => showCommand($("command").hidden || !followMode, true));
  $("replay-btn").addEventListener("click", async (e) => {
    if (!current) return;
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const run = await api(`/api/runs/${current.id}/replay`, { method: "POST" });
      banner(run.reproduced_all ? "Replay reproduced every query result and the report exactly." : "Replay finished, but some results differ from the saved run. See the evidence below.", run.reproduced_all ? "info" : "error");
      location.hash = `run=${run.id}`;
    } catch (err) {
      banner(err.message, "error");
    } finally {
      button.disabled = false;
    }
  });
  $("copy-summary").addEventListener("click", async (e) => {
    e.preventDefault();
    if (!current || !current.report) return banner("This investigation has no report to copy.", "error");
    try {
      await navigator.clipboard.writeText(summaryText(current));
      banner("Summary copied. Paste it into an email or Slack.", "info");
    } catch {
      banner("Your browser blocked copying. Use the Markdown export instead.", "error");
    }
  });
  $("new-btn").addEventListener("click", () => {
    location.hash = "new";
  });
  $("jump").addEventListener("input", drawRail);
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      showCommand(true);
    } else if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      e.preventDefault();
      $("jump").focus();
    }
  });
  // Close the export menu after a choice or a click elsewhere.
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#export-menu summary")) $("export-menu").open = false;
  });
  // In-page links scroll without touching the hash, which holds the open run.
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a.src");
    if (!a) return;
    e.preventDefault();
    const el = document.querySelector(a.getAttribute("href"));
    if (!el) return;
    for (let d = el.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
    el.scrollIntoView({ block: "start" });
  });

  // ---------- monthly report ----------

  // The page has three views: an investigation, the monthly report, and data and rules.
  function showView(view) {
    $("report-view").hidden = view !== "report";
    $("data-view").hidden = view !== "data";
    $("run-head").hidden = view !== "run";
    $("report-link").classList.toggle("active", view === "report");
    $("data-link").classList.toggle("active", view === "data");
    if (view !== "run") $("investigation").hidden = true;
  }

  async function loadData() {
    const d = await api("/api/data");
    $("d-source").textContent = `${d.source.name} · ${d.source.kind}`;
    $("d-source-note").textContent = d.source.note;
    $("d-rules").innerHTML = d.rules.map((r) => `<li>${esc(r)}</li>`).join("");
    const range = (t) => (t.first_date ? `${t.first_date} to ${t.last_date}` : "");
    $("d-tables").innerHTML = `<table><thead><tr><th>Table</th><th class="wrap">What it holds</th><th class="wrap">Columns</th><th>Rows</th><th>Dates</th></tr></thead><tbody>`
      + d.tables.map((t) => `<tr><td>${esc(t.name)}</td><td class="wrap">${esc(t.about)}</td><td class="wrap">${t.columns.map(esc).join(", ")}</td><td>${t.rows}</td><td>${range(t)}</td></tr>`).join("")
      + "</tbody></table>";
    $("d-checks").innerHTML = d.checks.map((c) => `<li><span class="pill ${c.passed ? "ok" : "rejected"}">${c.passed ? "pass" : "fail"}</span>${esc(c.check)}</li>`).join("");
    $("d-missing").innerHTML = d.not_in_data.map((x) => `<li>${esc(x)}</li>`).join("");
  }

  // Month picker: one click picks a month; a second click picks the other end of a range.
  let pickStart = null;
  const monthLabel = (m) => new Date(m + "-01T00:00:00Z").toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  function drawMonths(months, first, last) {
    $("r-months").innerHTML = months.map((m) => {
      const cls = [m >= first && m <= last ? "in" : "", m === first ? "start" : "", m === last ? "end" : "", m === pickStart ? "pending" : ""].join(" ");
      return `<button type="button" class="month ${cls}" data-month="${m}" aria-pressed="${m >= first && m <= last}">${monthLabel(m)}</button>`;
    }).join("");
  }
  $("r-months").addEventListener("click", (e) => {
    const b = e.target.closest("button.month");
    if (!b) return;
    const m = b.dataset.month;
    if (pickStart === null) { pickStart = m; $("r-first").value = m; $("r-last").value = m; }
    else { [$("r-first").value, $("r-last").value] = [pickStart, m].sort(); pickStart = null; }
    $("report-form").dispatchEvent(new Event("change", { bubbles: true }));
  });

  // Two-way choices as a row of buttons. The hidden select keeps the value, so the form logic is unchanged.
  function drawSegs() {
    document.querySelectorAll("select.seg-source").forEach((sel) => {
      let row = sel.nextElementSibling;
      if (!row || !row.classList.contains("seg")) {
        row = document.createElement("div");
        row.className = "seg"; row.setAttribute("role", "group");
        sel.after(row);
        row.addEventListener("click", (e) => {
          const b = e.target.closest("button");
          if (!b || sel.value === b.dataset.value) return;
          sel.value = b.dataset.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
      row.innerHTML = [...sel.options].map((o) => {
        const rule = /\(company rule\)/.test(o.text);
        return `<button type="button" class="month ${o.value === sel.value ? "start" : ""}" data-value="${o.value}" aria-pressed="${o.value === sel.value}">${esc(o.text.replace(/ \(.*\)$/, ""))}${rule ? ` <span class="tag">rule</span>` : ""}</button>`;
      }).join("");
    });
  }

  const openMonths = new Set();
  let lastReport = null;
  $("r-table").addEventListener("click", (e) => {
    const b = e.target.closest("button.tog");
    if (!b || !lastReport) return;
    const months = [...new Set(lastReport.rows.map((x) => x.month))];
    const m = b.dataset.month;
    if (m === "*") { const all = months.every((x) => openMonths.has(x)); months.forEach((x) => all ? openMonths.delete(x) : openMonths.add(x)); }
    else openMonths.has(m) ? openMonths.delete(m) : openMonths.add(m);
    renderReportTable(lastReport);
  });

  async function loadReport() {
    const params = new URLSearchParams(location.hash.split("?")[1] || "");
    const r = await api("/api/report?" + params);
    const opts = r.months_available.map((m) => `<option>${m}</option>`).join("");
    $("r-first").innerHTML = opts;
    $("r-last").innerHTML = opts;
    $("r-first").value = r.first;
    $("r-last").value = r.last;
    drawMonths(r.months_available, r.first, r.last);
    $("r-refunds-by").value = r.refunds_by;
    $("r-gross").value = r.gross;
    drawSegs();
    if (!r.follows_rules) $("rule-test").open = true;
    $("r-coverage").textContent = `The data has orders from ${r.coverage.first} to ${r.coverage.last}, so the first and last months may be partial.`;
    renderReportTable(r);
  }

  function renderReportTable(r) {
    const key = (x) => x.month + "|" + x.segment;
    const rule = Object.fromEntries(r.rule_rows.map((x) => [key(x), x]));
    const months = [...new Set([...r.rows, ...r.rule_rows].map((x) => x.month))];
    const fields = ["gross_cents", "refunds_cents", "net_cents"];
    const zero = { gross_cents: 0, refunds_cents: 0, net_cents: 0 };
    const sumOf = (rows) => Object.fromEntries(fields.map((f) => [f, rows.reduce((t, x) => t + x[f], 0)]));
    const cell = (x, base) => fields.map((f) => x[f] === base[f] ? `<td>${usd(x[f])}</td>`
      : `<td class="changed">${usd(x[f])}<span class="was">rule ${usd(base[f])}</span></td>`).join("");
    const monthName = (m) => new Date(m + "-01T00:00:00Z").toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
    // Change in net sales against the same row one month earlier.
    const change = (now, before) => before === null ? `<td class="muted">–</td>`
      : `<td class="${now - before < 0 ? "down" : ""}">${signed(now - before)}</td>`;
    // One row per month; its + shows the segment rows under it. The header's + opens every month.
    let body = "", prev = null;
    const allOpen = months.every((m) => openMonths.has(m));
    for (const m of months) {
      const segs = [...new Set([...r.rows, ...r.rule_rows].filter((x) => x.month === m).map((x) => x.segment))].sort();
      const pick = (rows, s, mm) => rows.find((x) => x.month === mm && x.segment === s) || zero;
      const total = (mm) => sumOf(r.rows.filter((x) => x.month === mm));
      const isOpen = openMonths.has(m);
      body += `<tr class="month-row"><td>${monthName(m)}</td><td class="muted">All</td>${cell(total(m), sumOf(r.rule_rows.filter((x) => x.month === m)))}${change(total(m).net_cents, prev && total(prev).net_cents)}<td class="tog-cell"><button type="button" class="tog" data-month="${m}" aria-expanded="${isOpen}" aria-label="${isOpen ? "Hide" : "Show"} segments for ${monthName(m)}">${isOpen ? "−" : "+"}</button></td></tr>`;
      if (isOpen) body += segs.map((s) => `<tr class="seg-row"><td></td><td>${esc(cap(s))}</td>${cell(pick(r.rows, s, m), pick(r.rule_rows, s, m))}${change(pick(r.rows, s, m).net_cents, prev && pick(r.rows, s, prev).net_cents)}<td></td></tr>`).join("");
      prev = m;
    }
    $("r-table").innerHTML = `<table><thead><tr><th>Month</th><th>Segment</th><th>Gross</th><th>Refunds</th><th>Net</th><th>Net vs prior month</th><th class="tog-cell"><button type="button" class="tog" data-month="*" aria-expanded="${allOpen}" aria-label="${allOpen ? "Hide" : "Show"} all segments">${allOpen ? "−" : "+"}</button></th></tr></thead><tbody>${body}</tbody></table>`;
    lastReport = r;
    $("r-note").hidden = true;
    $("r-note").textContent = r.follows_rules ? "" : "These figures break a company rule on purpose. Blue figures changed; the company rule gives the figure underneath.";
    $("r-sql").textContent = `-- start = ${r.params.start}, end (excluded) = ${r.params.end}\n${r.sql}`;
    $("r-raw").innerHTML = `<table><thead><tr>${["month", "segment", ...fields].map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>`
      + r.rows.map((x) => `<tr><td>${x.month}</td><td>${esc(x.segment)}</td>${fields.map((f) => `<td>${x[f].toLocaleString("en-US")}</td>`).join("")}</tr>`).join("") + "</tbody></table>";
  }

  $("report-view").addEventListener("change", (e) => {
    // Keep From on or before To: moving one past the other moves both.
    if ($("r-first").value > $("r-last").value) {
      if (e.target.id === "r-first") $("r-last").value = $("r-first").value;
      else $("r-first").value = $("r-last").value;
    }
    const p = new URLSearchParams({ first: $("r-first").value, last: $("r-last").value, refunds_by: $("r-refunds-by").value, gross: $("r-gross").value });
    location.hash = "report?" + p;
  });
  // Open the report on the months of the investigation that is open, if any.
  $("report-link").addEventListener("click", (e) => {
    const periods = current && current.report ? current.report.periods : [];
    if (!periods.length) return;
    e.preventDefault();
    location.hash = "report?" + new URLSearchParams({ first: periods[0].start.slice(0, 7), last: periods.at(-1).start.slice(0, 7) });
  });

  async function route() {
    const id = (location.hash.match(/run=([\w-]+)/) || [])[1];
    const view = location.hash.startsWith("#report") ? "report" : location.hash === "#data" ? "data" : "run";
    showView(view);
    $("top").classList.remove("empty-page");
    $("splash").hidden = true; greetJob++;
    try {
      if (view !== "run" && !runs.length) await refreshRail();
      if (view === "report") return await loadReport();
      if (view === "data") return await loadData();
      if (id) return await open(id);
      await refreshRail();
      if (location.hash !== "#new" && runs.length) location.hash = `run=${landing().id}`;
      else { showEmpty(); drawRail(); }
    } catch (e) {
      banner(e.message, "error");
    }
  }
  window.addEventListener("hashchange", route);
  // The chart picks its layout from its width, so redraw it when that changes.
  let wasNarrow = null;
  window.addEventListener("resize", () => {
    const narrow = $("bridge").clientWidth < 520;
    if (current && current.report && narrow !== wasNarrow) renderChart(current.report, current.report.periods.length >= 2 ? [current.report.periods[0], current.report.periods.at(-1)] : null);
    wasNarrow = narrow;
  });
  // Mark tables that scroll sideways, after anything renders or the window resizes.
  const markScrollers = () => document.querySelectorAll(".table-wrap").forEach((w) => w.classList.toggle("more", w.scrollWidth > w.clientWidth + 1));
  new MutationObserver(() => requestAnimationFrame(markScrollers)).observe($("top"), { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "hidden"] });
  window.addEventListener("resize", markScrollers);

  // On a phone the saved list starts folded, so the answer is the first thing on screen.
  if (matchMedia("(max-width: 900px)").matches) $("saved").open = false;
  route();
})();
