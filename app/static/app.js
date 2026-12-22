// Investigation page. Loads saved runs from the API and renders one at a time.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Money is stored and computed in integer cents; dollars are display only.
  const usd = (cents) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (cents) => (cents > 0 ? "+" : cents < 0 ? "−" : "±") + usd(Math.abs(cents));
  const cents = (n) => n.toLocaleString("en-US") + "¢";
  const src = (id) => `<a class="src" href="#${esc(id)}" title="Produced by query ${esc(id)}">${esc(id)}</a>`;
  const short = (label) => String(label).split(" ")[0];

  const EXAMPLES = [
    "Why did net sales drop from August to September 2026?",
    "How did refunds change between July and October 2026?",
    "Which customer segment drove the change in September net sales?",
  ];
  let current = null;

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

  async function refreshRail() {
    const runs = await api("/api/runs");
    const children = (id) => runs.filter((r) => r.parent_id === id);
    const item = (r, depth) => `<a class="rail-item ${current && r.id === current.id ? "active" : ""} ${depth ? "child" : ""}" href="#run=${r.id}">
        <span>${r.replay_of ? "Replay · " : ""}${esc(r.question)}</span><span class="badge ${r.mode}">${r.mode}</span></a>` + children(r.id).map((c) => item(c, depth + 1)).join("");
    $("rail-list").innerHTML = runs.filter((r) => !r.parent_id || !runs.some((p) => p.id === r.parent_id)).map((r) => item(r, 0)).join("")
      || `<div class="rail-meta">No saved investigations yet.</div>`;
    return runs;
  }

  async function open(id) {
    current = await api(`/api/runs/${encodeURIComponent(id)}`);
    render(current);
    refreshRail();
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
    $("empty").hidden = true;
    $("investigation").hidden = false;
    $("question").value = run.question;
    const report = run.report;
    const periods = report ? report.periods : [];

    $("mode-badge").textContent = run.mode;
    $("mode-badge").className = "badge " + run.mode;
    const statusLabel = { complete: "COMPLETE", complete_with_warnings: "CHECK WARNINGS", incomplete: "INCOMPLETE", failed: "FAILED" }[run.status] || run.status;
    $("status-badge").textContent = statusLabel;
    $("status-badge").className = "badge status-" + run.status;
    $("answer-meta").textContent = `${run.model_config.model} · effort ${run.model_config.effort} · ${run.created_at}` + (run.parent_id ? " · follow-up" : "") + (run.replay_of ? ` · replay of ${run.replay_of}` : "");
    $("headline").textContent = report ? report.headline : "No report was produced.";
    $("stop-note").hidden = run.status === "complete";
    $("stop-note").textContent = run.status === "complete" ? "" : `Stopped: ${run.stop_reason}. Queries that ran are shown below.`;

    const two = periods.length >= 2 ? [periods[0], periods[periods.length - 1]] : null;
    renderKpis(periods, two);
    renderBridge(two);
    renderBreakdown(report, two);
    renderFacts(report);
    renderChecks(run.checks);
    renderEvidence(run);

    $("export-md").href = `/api/runs/${run.id}/export.md`;
    $("export-json").href = `/api/runs/${run.id}/export.json`;
    $("followup").value = "";
  }

  function renderKpis(periods, two) {
    $("kpi-card").hidden = !periods.length;
    if (!periods.length) return;
    if (two) {
      const [a, b] = two;
      const dG = b.gross_cents - a.gross_cents, dR = b.refunds_cents - a.refunds_cents;
      const gross = Math.abs(dG) <= Math.abs(a.gross_cents) * 0.02 ? "Gross sales held flat" : `Gross sales ${dG > 0 ? "rose" : "fell"} ${usd(Math.abs(dG))}`;
      const refunds = dR === 0 ? "refunds were unchanged" : `refunds ${dR > 0 ? "rose" : "fell"} ${usd(Math.abs(dR))}`;
      $("kpi-title").textContent = `${gross}; ${refunds}`;
    } else {
      $("kpi-title").textContent = `Totals for ${periods[0].label}`;
    }
    const cur = two ? two[1] : periods[0], prev = two ? two[0] : null;
    const kpi = (label, key, badWhenUp) => {
      const delta = prev ? cur[key] - prev[key] : null;
      const cls = delta === null || delta === 0 ? "flat" : (delta > 0) === badWhenUp ? "down" : "up";
      return `<div class="kpi">
        <div class="kpi-label">${label}${src(cur.source_query)}</div>
        <div class="kpi-pair"><span class="kpi-value" title="${cents(cur[key])}">${usd(cur[key])}</span>${delta === null ? "" : `<span class="delta ${cls}">${signed(delta)}</span>`}</div>
        ${prev ? `<div class="kpi-prev">${esc(prev.label)}: ${usd(prev[key])}</div>` : ""}
        <div class="kpi-caption">${esc(cur.label)}: ${esc(cur.start)} to ${esc(cur.end_exclusive)} (end excluded) · ${cents(cur[key])}</div>
      </div>`;
    };
    $("kpis").innerHTML = kpi("Gross sales", "gross_cents", false) + kpi("Refunds", "refunds_cents", true) + kpi("Net sales", "net_cents", false);
  }

  function renderBridge(two) {
    $("bridge-card").hidden = !two;
    if (!two) return;
    const [a, b] = two;
    const d = { gross: b.gross_cents - a.gross_cents, refunds: b.refunds_cents - a.refunds_cents, net: b.net_cents - a.net_cents };
    const bigger = Math.abs(d.refunds) >= Math.abs(d.gross) ? "refunds" : "gross sales";
    $("bridge-title").textContent = `The change in ${bigger} drives most of the ${usd(Math.abs(d.net))} ${d.net < 0 ? "drop" : "rise"} in net sales`;
    const steps = [
      { label: `${short(a.label)} net`, from: 0, to: a.net_cents, kind: "total" },
      { label: "Gross sales", from: a.net_cents, to: a.net_cents + d.gross, kind: d.gross >= 0 ? "up" : "down" },
      { label: "Refunds", from: a.net_cents + d.gross, to: a.net_cents + d.gross - d.refunds, kind: d.refunds > 0 ? "down" : "up" },
      { label: `${short(b.label)} net`, from: 0, to: b.net_cents, kind: "total" },
    ];
    const W = 900, H = 240, top = 28, bottom = 36, pad = 8;
    const max = Math.max(1, ...steps.map((s) => Math.max(s.from, s.to))) * 1.08;
    const y = (v) => top + (H - top - bottom) * (1 - v / max);
    const slot = (W - 2 * pad) / steps.length, bw = slot * 0.52;
    const color = { total: "#10141C", up: "#10B981", down: "#DC2626" };
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bridge from ${esc(a.label)} net sales to ${esc(b.label)} net sales">`;
    svg += `<line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(16,20,28,.15)"/>`;
    steps.forEach((s, i) => {
      const x = pad + slot * i + (slot - bw) / 2;
      const y1 = y(Math.max(s.from, s.to)), h = Math.max(y(Math.min(s.from, s.to)) - y1, 2);
      svg += `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" rx="3" fill="${color[s.kind]}" opacity=".88"/>`;
      svg += `<text class="val" x="${x + bw / 2}" y="${y1 - 8}" text-anchor="middle">${s.kind === "total" ? usd(s.to) : signed(s.to - s.from)}</text>`;
      svg += `<text x="${x + bw / 2}" y="${H - 12}" text-anchor="middle">${esc(s.label)}</text>`;
      if (i < steps.length - 1) {
        const nx = pad + slot * (i + 1) + (slot - bw) / 2;
        svg += `<line x1="${x + bw}" x2="${nx}" y1="${y(s.to)}" y2="${y(s.to)}" stroke="rgba(16,20,28,.3)" stroke-dasharray="3 3"/>`;
      }
    });
    $("bridge").className = "bridge";
    $("bridge").innerHTML = svg + `</svg><p class="footnote">Change in net = change in gross − change in refunds: ${signed(d.gross)} − ${usd(d.refunds)} = ${signed(d.net)}. Source ${src(b.source_query)}</p>`;
  }

  function renderBreakdown(report, two) {
    const bd = report && report.breakdown;
    const show = bd && bd.rows.length && two;
    $("segment-card").hidden = !show;
    if (!show) return;
    const [a, b] = two;
    const groups = [...new Set(bd.rows.map((r) => r.group))];
    const pick = (g, p) => bd.rows.find((r) => r.group === g && r.period_label === p.label) || { gross_cents: 0, refunds_cents: 0, net_cents: 0 };
    const rows = groups.map((g) => {
      const x = pick(g, a), y = pick(g, b);
      return { group: g, netA: x.net_cents, netB: y.net_cents, dG: y.gross_cents - x.gross_cents, dR: y.refunds_cents - x.refunds_cents, dN: y.net_cents - x.net_cents };
    }).sort((p, q) => p.dN - q.dN);
    const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
    const totalDrop = b.net_cents - a.net_cents;
    $("segment-tag").textContent = `Breakdown by ${bd.dimension}`;
    $("segment-title").textContent = rows[0].dN < 0 && totalDrop < 0
      ? `${rows[0].group[0].toUpperCase() + rows[0].group.slice(1)} accounts for ${usd(Math.abs(rows[0].dN))} of the ${usd(Math.abs(totalDrop))} drop`
      : `Net sales change by ${bd.dimension}`;
    const tr = (r, total) => `<tr class="${total ? "total" : ""}"><td>${esc(r.group)}</td><td>${usd(r.netA)}</td><td>${usd(r.netB)}</td>
      <td>${signed(r.dG)}</td><td class="${r.dR > 0 ? "down" : ""}">${signed(r.dR)}</td><td class="${r.dN < 0 ? "down" : ""}">${signed(r.dN)}</td></tr>`;
    $("segments").innerHTML = `<table><thead><tr><th>${esc(bd.dimension)}</th><th>Net ${esc(short(a.label))}</th><th>Net ${esc(short(b.label))}</th><th>Δ Gross</th><th>Δ Refunds</th><th>Δ Net</th></tr></thead>
      <tbody>${rows.map((r) => tr(r)).join("")}${tr({ group: "Total", netA: sum("netA"), netB: sum("netB"), dG: sum("dG"), dR: sum("dR"), dN: sum("dN") }, true)}</tbody></table>`;
    const ok = sum("netA") === a.net_cents && sum("netB") === b.net_cents;
    $("segment-note").innerHTML = `Refunds are assigned to the segment of the customer on the original order. Totals ${ok ? "match" : "<strong>do not match</strong>"} the figures above. Source ${src(bd.source_query)}`;
  }

  function renderFacts(report) {
    $("facts-card").hidden = !report;
    if (!report) return;
    $("facts-title").textContent = report.missing_evidence.length
      ? "What the queries establish, and what they can't"
      : "What the queries establish";
    $("facts").innerHTML = report.facts.map((f) => `<li>${esc(f.text)}${src(f.source_query)}</li>`).join("");
    $("gaps").innerHTML = report.missing_evidence.map((g) => `<li>${esc(g)}</li>`).join("") || "<li>None stated.</li>";
    $("assumptions").innerHTML = report.assumptions.map((g) => `<li>${esc(g)}</li>`).join("") || "<li>None stated.</li>";
  }

  function renderChecks(checks) {
    const failed = checks.filter((c) => !c.passed).length;
    $("checks-title").textContent = failed ? `${failed} of ${checks.length} checks failed. Treat the flagged figures with care.` : `All ${checks.length} checks passed: every reported figure matches a query result`;
    $("checks").innerHTML = checks.map((c) => `<li class="${c.passed ? "pass" : "fail"}"><span class="pill ${c.passed ? "ok" : "error"}">${c.passed ? "pass" : "fail"}</span>${esc(c.check)}${c.detail ? ` <span class="muted">(${esc(c.detail)})</span>` : ""}</li>`).join("");
  }

  function renderEvidence(run) {
    const failed = run.attempts.filter((a) => a.status !== "ok").length;
    $("evidence-title").textContent = `${run.attempts.length} ${run.attempts.length === 1 ? "query" : "queries"} ran${failed ? `, ${failed} failed or ${failed === 1 ? "was" : "were"} rejected` : ""}. Figures above link to them.`;
    $("attempts").innerHTML = Array.from({ length: run.max_attempts }, (_, i) => `<span class="pip ${run.attempts[i] ? run.attempts[i].status : ""}"></span>`).join("")
      + `<span style="margin-left:6px">${run.attempts.length} of ${run.max_attempts} attempts</span>`;
    $("evidence").innerHTML = run.attempts.map((a, i) => `
      <details class="attempt" id="${esc(a.id)}" ${i === 0 ? "open" : ""}>
        <summary><span class="attempt-id">${esc(a.id)}</span><span>${esc(a.purpose)}</span><span class="mono muted ms">${a.ms} ms · ${a.row_count} rows${a.truncated ? " (cut)" : ""}</span><span class="pill ${a.status}">${a.status}</span></summary>
        <div class="attempt-body">
          <pre class="sql">${esc(a.sql)}</pre>
          ${a.error ? `<div class="err">Error: ${esc(a.error)}</div>` : a.rows.length ? `<div class="table-wrap"><table><thead><tr>${a.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${a.rows.map((r) => `<tr>${r.map((v) => `<td>${typeof v === "number" ? v.toLocaleString("en-US") : esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<div class="muted">No rows matched.</div>`}
        </div>
      </details>`).join("") || `<p class="muted">No queries ran.</p>`;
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
  $("replay-btn").addEventListener("click", async () => {
    if (!current) return;
    try {
      const run = await api(`/api/runs/${current.id}/replay`, { method: "POST" });
      banner(run.reproduced_all ? "Replay reproduced every query result and the report exactly." : "Replay finished, but some results differ from the saved run. See the evidence below.", run.reproduced_all ? "info" : "error");
      location.hash = `run=${run.id}`;
    } catch (err) {
      banner(err.message, "error");
    }
  });
  $("new-btn").addEventListener("click", () => {
    current = null;
    location.hash = "";
    $("investigation").hidden = true;
    $("empty").hidden = false;
    $("question").value = "";
    $("question").focus();
    refreshRail();
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a.src");
    if (!a) return;
    const el = document.querySelector(a.getAttribute("href"));
    if (el) el.open = true;
  });

  async function route() {
    const id = (location.hash.match(/run=([\w-]+)/) || [])[1];
    try {
      if (id) return await open(id);
      const runs = await refreshRail();
      if (runs.length) location.hash = `run=${runs[0].id}`;
      else { $("empty").hidden = false; $("investigation").hidden = true; }
    } catch (e) {
      banner(e.message, "error");
    }
  }
  window.addEventListener("hashchange", route);
  route();
})();
