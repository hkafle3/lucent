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
  const short = (label) => String(label).split(" ")[0];
  const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

  const EXAMPLES = [
    "Why did net sales drop from August to September 2026?",
    "How did refunds change between July and October 2026?",
    "Which customer segment drove the change in September net sales?",
  ];
  let current = null;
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
  }

  function showCommand(open) {
    $("command").hidden = !open;
    $("ask-btn").classList.toggle("on", open);
    if (open) $("question").focus();
  }

  // ---------- sidebar ----------

  async function refreshRail() {
    runs = await api("/api/runs");
    drawRail();
    return runs;
  }

  function drawRail() {
    const q = $("jump").value.trim().toLowerCase();
    const children = (id) => runs.filter((r) => r.parent_id === id);
    const item = (r, depth) => `<a class="rail-item ${current && r.id === current.id ? "active" : ""} ${depth ? "child" : ""}" href="#run=${r.id}">
        <span class="swatch ${r.mode}" aria-hidden="true"></span>
        <span><span class="rail-q">${r.replay_of ? "Replay · " : ""}${esc(r.question)}</span><span class="rail-mode">${r.mode}</span></span></a>`
      + children(r.id).map((c) => item(c, depth + 1)).join("");
    const html = q
      ? runs.filter((r) => r.question.toLowerCase().includes(q)).map((r) => item(r, 0)).join("")
      : runs.filter((r) => !r.parent_id || !runs.some((p) => p.id === r.parent_id)).map((r) => item(r, 0)).join("");
    $("rail-list").innerHTML = html || `<div class="rail-mode" style="padding:8px">${q ? "No match." : "No saved investigations yet."}</div>`;
  }

  // ---------- data flow ----------

  async function open(id) {
    current = await api(`/api/runs/${encodeURIComponent(id)}`);
    render(current);
    refreshRail();
  }

  function showEmpty() {
    current = null;
    $("investigation").hidden = true;
    $("meta-row").hidden = true;
    $("stop-note").hidden = true;
    $("headline").textContent = "Ask what changed in sales.";
    for (const id of ["followup-btn", "export-menu"]) $(id).hidden = true;
    showCommand(true);
  }

  async function ask(question, parentId, button) {
    banner(parentId ? "Investigating the follow-up…" : "Investigating… the model is running queries. This usually takes under a minute.", "info");
    button.disabled = true;
    try {
      const run = await api("/api/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, parent_id: parentId }) });
      banner("");
      location.hash = `run=${run.id}`;
    } catch (e) {
      banner(e.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  // ---------- rendering ----------

  function render(run) {
    const report = run.report;
    const periods = report ? report.periods : [];
    const two = periods.length >= 2 ? [periods[0], periods[periods.length - 1]] : null;

    $("investigation").hidden = false;
    $("meta-row").hidden = false;
    for (const id of ["followup-btn", "export-menu"]) $(id).hidden = false;
    showCommand(false);
    $("question").value = run.question;

    // Highlight the first money phrase of the headline, e.g. "fell $95.00".
    const headline = esc(report ? report.headline : "No report was produced.");
    $("headline").innerHTML = headline.replace(/((?:fell|rose|dropped|declined|grew|increased|decreased|by)\s+)?\$[\d,]+(?:\.\d{2})?/, (m) => `<span class="accent">${m}</span>`);
    $("mode-badge").textContent = run.mode;
    $("mode-badge").className = "badge " + run.mode;
    $("mode-note").textContent = {
      LIVE: "Answered by the model, saved " + run.created_at.slice(0, 10),
      REPLAY: "Saved model responses, queries rerun on the data",
      SIMULATED: "Demo run with hand-written model responses",
    }[run.mode] || "";
    // A complete run needs no status badge: the trust line below the title covers it.
    $("status-badge").hidden = run.status === "complete";
    $("status-badge").textContent = { complete_with_warnings: "Check warnings", incomplete: "Incomplete", failed: "Failed" }[run.status] || run.status;
    $("status-badge").className = "badge status-" + run.status;
    const passed = run.checks.filter((c) => c.passed).length;
    $("trust").hidden = !report;
    $("trust").innerHTML = passed === run.checks.length
      ? `<span class="trust-mark ok" aria-hidden="true">✓</span>All ${run.checks.length} checks passed. Every figure on this page matches a query run on the sales data. <a href="#evidence-section" class="trust-link">See how we got this</a>`
      : `<span class="trust-mark warn" aria-hidden="true">!</span>${run.checks.length - passed} of ${run.checks.length} checks failed, so some figures may not match the queries. <a href="#evidence-section" class="trust-link">Review the checks</a>`;
    $("answer-meta").textContent = `${run.model_config.model} · effort ${run.model_config.effort} · ${run.created_at.replace("T", " ").slice(0, 16)} UTC`
      + (run.parent_id ? " · follow-up" : "") + (run.replay_of ? ` · replay of ${run.replay_of}` : "");
    const stopped = run.status === "incomplete" || run.status === "failed";
    $("stop-note").hidden = !stopped;
    $("stop-note").textContent = stopped ? `The investigation stopped before it finished (${run.stop_reason}). The queries that ran are shown below.` : "";

    renderStrip(run, periods, two);
    renderBridge(two);
    renderBreakdown(report, two);
    renderFacts(report);
    renderEvidence(run);

    $("export-md").href = `/api/runs/${run.id}/export.md`;
    $("export-json").href = `/api/runs/${run.id}/export.json`;
    $("followup").value = "";
  }

  function renderStrip(run, periods, two) {
    const cur = two ? two[1] : periods[0];
    const prev = two ? two[0] : null;
    const money = (label, key, badWhenUp) => {
      if (!cur) return "";
      const delta = prev ? cur[key] - prev[key] : null;
      const cls = delta === null || delta === 0 ? "flat" : (delta > 0) === badWhenUp ? "down" : "up";
      return `<div class="kpi">
        <div class="kpi-label">${label}${src(cur.source_query)}</div>
        <div class="kpi-pair"><span class="kpi-value" title="${cents(cur[key])}">${usd(cur[key])}</span>${delta === null ? "" : `<span class="delta ${cls}">${signed(delta)}</span>`}</div>
        <div class="kpi-caption">${esc(cur.label)}${prev ? `, ${delta > 0 ? "up from" : delta < 0 ? "down from" : "same as"} ${usd(prev[key])} in ${esc(short(prev.label))}` : ""}</div>
      </div>`;
    };
    $("kpis").innerHTML = money("Gross sales", "gross_cents", false) + money("Refunds", "refunds_cents", true) + money("Net sales", "net_cents", false);
  }

  function renderBridge(two) {
    $("bridge").parentElement.hidden = !two;
    if (!two) return;
    const [a, b] = two;
    const d = { gross: b.gross_cents - a.gross_cents, refunds: b.refunds_cents - a.refunds_cents, net: b.net_cents - a.net_cents };
    const refundsLead = Math.abs(d.refunds) >= Math.abs(d.gross);
    $("bridge-label").textContent = `Net sales bridge (${short(a.label)} → ${short(b.label)})`;
    $("bridge-src").innerHTML = src(b.source_query);
    $("bridge-title").textContent = `The change in ${refundsLead ? "refunds" : "gross sales"} drives most of the ${usd(Math.abs(d.net))} ${d.net < 0 ? "drop" : "rise"} in net sales`;
    const steps = [
      { label: `${short(a.label)} net`, from: 0, to: a.net_cents, kind: "total" },
      { label: "Gross sales", from: a.net_cents, to: a.net_cents + d.gross, kind: d.gross >= 0 ? "up" : "down", lead: !refundsLead },
      { label: "Refunds", from: a.net_cents + d.gross, to: a.net_cents + d.gross - d.refunds, kind: d.refunds > 0 ? "down" : "up", lead: refundsLead },
      { label: `${short(b.label)} net`, from: 0, to: b.net_cents, kind: "total" },
    ];
    const W = 640, H = 270, top = 40, bottom = 34;
    // Crop the axis so a small change is not lost next to large totals. Totals get a break mark.
    const vals = steps.flatMap((s) => (s.kind === "total" ? [s.to] : [s.from, s.to]));
    const hi = Math.max(...vals), lo0 = Math.min(...vals);
    const lo = Math.max(0, Math.floor((lo0 - Math.max(hi - lo0, 1) * 0.8) / 100) * 100);
    const max = hi + (hi - lo) * 0.06;
    const y = (v) => top + (H - top - bottom) * (1 - (Math.max(v, lo) - lo) / (max - lo));
    const slot = W / steps.length, bw = 30;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bridge from ${esc(a.label)} net sales to ${esc(b.label)} net sales">
      <defs>
        <linearGradient id="g-total" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5B7BF2"/><stop offset="1" stop-color="#B7A4F5"/></linearGradient>
        <linearGradient id="g-up" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1FA774"/><stop offset="1" stop-color="#9EE0C4"/></linearGradient>
        <linearGradient id="g-down" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DB4F78"/><stop offset="1" stop-color="#8D8CF2"/></linearGradient>
      </defs>
      <line class="grid" x1="0" x2="${W}" y1="${y(a.net_cents)}" y2="${y(a.net_cents)}"/>
      <line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(16,20,28,.15)"/>`;
    steps.forEach((s, i) => {
      const cx = slot * i + slot / 2, x = cx - bw / 2;
      const y1 = y(Math.max(s.from, s.to)), h = Math.max(y(Math.min(s.from, s.to)) - y1, 3);
      const faded = s.kind !== "total" && !s.lead;
      svg += `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" rx="6" fill="url(#g-${s.kind})" opacity="${faded ? 0.55 : 1}"/>`;
      if (s.kind === "total" && lo > 0) svg += `<path d="M${x - 3} ${y(lo) - 12} l${bw / 2 + 3} -5 l${bw / 2 + 3} 5" stroke="#fff" stroke-width="3" fill="none"/>`;
      if (s.lead) svg += `<circle cx="${cx}" cy="${y1}" r="3" fill="#fff" stroke="#8D8CF2" stroke-width="1.5"/>`;
      svg += `<text class="val" x="${cx}" y="${y1 - 12}" text-anchor="middle">${s.kind === "total" ? usd(s.to) : signed(s.to - s.from)}</text>`;
      svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${esc(s.label)}</text>`;
    });
    $("bridge").innerHTML = svg + `</svg><p class="footnote">Change in net = change in gross − change in refunds: ${signed(d.gross)} − ${usd(d.refunds)} = ${signed(d.net)}.${lo > 0 ? ` The axis starts at ${usd(lo)} so the changes stay visible.` : ""}</p>`;
  }

  function renderBreakdown(report, two) {
    const bd = report && report.breakdown;
    const show = bd && bd.rows.length && two;
    $("breakdown-section").hidden = !show;
    $("exact-card").hidden = !show;
    if (!show) return;
    const [a, b] = two;
    const groups = [...new Set(bd.rows.map((r) => r.group))];
    const pick = (g, p) => bd.rows.find((r) => r.group === g && r.period_label === p.label) || { gross_cents: 0, refunds_cents: 0, net_cents: 0 };
    const rows = groups.map((g) => {
      const x = pick(g, a), y = pick(g, b);
      return { group: g, netA: x.net_cents, netB: y.net_cents, dG: y.gross_cents - x.gross_cents, dR: y.refunds_cents - x.refunds_cents, dN: y.net_cents - x.net_cents };
    }).sort((p, q) => Math.abs(q.dN) - Math.abs(p.dN));
    const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
    const totalChange = b.net_cents - a.net_cents;
    const moved = rows.reduce((t, r) => t + Math.abs(r.dN), 0) || 1;

    $("segment-tag").innerHTML = `by ${esc(bd.dimension)} ${src(bd.source_query)}`;
    $("exact-title").textContent = `Exact figures by ${bd.dimension}, ${short(a.label)} to ${short(b.label)}`;
    $("segment-title").textContent = rows[0].dN < 0 && totalChange < 0
      ? `${cap(rows[0].group)} accounts for ${usd(Math.abs(rows[0].dN))} of the ${usd(Math.abs(totalChange))} drop`
      : `Net sales change by ${bd.dimension}`;
    $("map").innerHTML = rows.map((r) => `
      <div class="tile" style="flex:${Math.max(Math.abs(r.dN) / moved, 0.15)}">
        <div class="tile-head"><span class="tile-name">${esc(cap(r.group))}</span><span class="tile-share">${Math.round(Math.abs(r.dN) / moved * 100)}% of the ${totalChange < 0 ? "drop" : "change"}</span></div>
        <div class="tile-sub">net ${usd(r.netA)} → ${usd(r.netB)}</div>
        <div class="tile-net">${signed(r.dN)}</div>
        <div class="tile-sub">refunds ${signed(r.dR)} · gross ${signed(r.dG)}</div>
      </div>`).join("");

    const tr = (r, total) => `<tr class="${total ? "total" : ""}"><td>${esc(cap(r.group))}</td><td>${usd(r.netA)}</td><td>${usd(r.netB)}</td>
      <td>${signed(r.dG)}</td><td class="${r.dR > 0 ? "down" : ""}">${signed(r.dR)}</td><td class="${r.dN < 0 ? "down" : ""}">${signed(r.dN)}</td></tr>`;
    $("segments").innerHTML = `<table><thead><tr><th>${esc(bd.dimension)}</th><th>Net ${esc(short(a.label))}</th><th>Net ${esc(short(b.label))}</th><th>Δ Gross</th><th>Δ Refunds</th><th>Δ Net</th></tr></thead>
      <tbody>${rows.map((r) => tr(r)).join("")}${tr({ group: "Total", netA: sum("netA"), netB: sum("netB"), dG: sum("dG"), dR: sum("dR"), dN: sum("dN") }, true)}</tbody></table>`;
    const ok = sum("netA") === a.net_cents && sum("netB") === b.net_cents;
    $("segment-note").innerHTML = `Tile size shows each ${esc(bd.dimension)}'s share of the net change. Refunds are assigned to the segment of the customer on the original order. Totals ${ok ? "match" : "<strong>do not match</strong>"} the period figures above.`;
  }

  function renderFacts(report) {
    $("facts-card").hidden = !report;
    if (!report) return;
    $("facts-title").textContent = report.missing_evidence.length ? "What the queries establish, and what they can't" : "What the queries establish";
    $("facts").innerHTML = report.facts.map((f) => `<li>${esc(f.text)}${src(f.source_query)}</li>`).join("");
    $("gaps").innerHTML = report.missing_evidence.map((g) => `<li>${esc(g)}</li>`).join("") || "<li>None stated.</li>";
    $("assumptions").innerHTML = report.assumptions.map((g) => `<li>${esc(g)}</li>`).join("") || "<li>None stated.</li>";
    $("assumptions-title").textContent = `Assumptions (${report.assumptions.length})`;
  }

  function renderEvidence(run) {
    const failed = run.attempts.filter((a) => a.status !== "ok").length;
    $("evidence-title").textContent = `${run.attempts.length} ${run.attempts.length === 1 ? "query" : "queries"} ran${failed ? `, ${failed} failed or ${failed === 1 ? "was" : "were"} rejected` : ""}. Figures above link to them.`;
    $("attempts").innerHTML = Array.from({ length: run.max_attempts }, (_, i) => `<span class="pip ${run.attempts[i] ? run.attempts[i].status : ""}"></span>`).join("")
      + `<span style="margin-left:6px">${run.attempts.length} of ${run.max_attempts}</span>`;
    $("evidence").innerHTML = run.attempts.map((a) => `
      <details class="attempt" id="${esc(a.id)}">
        <summary><span class="attempt-id">${esc(a.id)}</span><span>${esc(a.purpose)}</span><span class="mono muted ms">${a.ms} ms · ${a.row_count} rows${a.truncated ? " (cut)" : ""}</span><span class="pill ${a.status}">${a.status}</span></summary>
        <div class="attempt-body">
          <pre class="sql">${esc(a.sql)}</pre>
          ${a.error ? `<div class="err">Error: ${esc(a.error)}</div>` : a.rows.length ? `<div class="table-wrap"><table><thead><tr>${a.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${a.rows.map((r) => `<tr>${r.map((v) => `<td>${typeof v === "number" ? v.toLocaleString("en-US") : esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<div class="muted">No rows matched.</div>`}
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
    if (q) ask(q, null, e.submitter);
  });
  $("followup-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("followup").value.trim();
    if (q && current) ask(q, current.id, e.submitter);
  });
  $("ask-btn").addEventListener("click", () => showCommand($("command").hidden));
  $("followup-btn").addEventListener("click", () => {
    $("followup-card").scrollIntoView({ block: "center" });
    $("followup").focus({ preventScroll: true });
  });
  $("replay-btn").addEventListener("click", async (e) => {
    if (!current) return;
    e.currentTarget.disabled = true;
    try {
      const run = await api(`/api/runs/${current.id}/replay`, { method: "POST" });
      banner(run.reproduced_all ? "Replay reproduced every query result and the report exactly." : "Replay finished, but some results differ from the saved run. See the evidence below.", run.reproduced_all ? "info" : "error");
      location.hash = `run=${run.id}`;
    } catch (err) {
      banner(err.message, "error");
    } finally {
      e.currentTarget.disabled = false;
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
    const a = e.target.closest("a.src, a.trust-link");
    if (!a) return;
    e.preventDefault();
    const el = document.querySelector(a.getAttribute("href"));
    if (!el) return;
    for (let d = el.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
    el.scrollIntoView({ block: "start" });
  });

  async function route() {
    const id = (location.hash.match(/run=([\w-]+)/) || [])[1];
    try {
      if (id) return await open(id);
      await refreshRail();
      if (location.hash !== "#new" && runs.length) location.hash = `run=${runs[0].id}`;
      else { showEmpty(); drawRail(); }
    } catch (e) {
      banner(e.message, "error");
    }
  }
  window.addEventListener("hashchange", route);
  route();
})();
