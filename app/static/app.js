// Renders one investigation object into the page.
// Skeleton: reads window.MOCK_INVESTIGATION. The real app fetches the same shape from the API.
(function () {
  const inv = window.MOCK_INVESTIGATION;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Money is stored and computed in integer cents; dollars are display only.
  const usd = (cents) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (cents) => (cents > 0 ? "+" : cents < 0 ? "−" : "±") + usd(Math.abs(cents)).replace("−", "");
  const cents = (n) => n.toLocaleString("en-US") + "¢";
  const pct = (a, b) => (b === 0 ? "n/a" : ((a / b) * 100).toFixed(1) + "%");
  const src = (id) => `<a class="src" href="#${id}" title="Produced by query ${id}">${id}</a>`;

  const [prev, cur] = inv.periods;
  const d = {
    gross: cur.gross_cents - prev.gross_cents,
    refunds: cur.refunds_cents - prev.refunds_cents,
    net: cur.net_cents - prev.net_cents,
  };

  // Rail
  $("rail-list").innerHTML = inv.saved.map((s) =>
    `<a class="rail-item ${s.id === inv.id ? "active" : ""}" href="#"><span>${esc(s.title)}</span><span class="badge ${s.status}">${s.status}</span></a>`).join("");

  // Ask
  $("question").value = inv.question;
  $("chips").innerHTML = ["Jul → Aug", "Aug → Sep", "Sep → Oct", "Custom range"].map((c) =>
    `<button type="button" class="chip ${c === "Aug → Sep" ? "on" : ""}">${c}</button>`).join("");

  // Answer first
  $("status-badge").textContent = inv.status;
  $("status-badge").className = "badge " + inv.status;
  $("answer-meta").textContent = `${prev.label} vs ${cur.label} · UTC · model: ${inv.model}`;
  const verb = d.net < 0 ? "fell" : "rose";
  $("headline").innerHTML =
    `Net sales <span class="${d.net < 0 ? "down" : ""}">${verb} ${usd(Math.abs(d.net))} (${pct(Math.abs(d.net), prev.net_cents)})</span> from ${prev.label.split(" ")[0]} to ${cur.label.split(" ")[0]} because refunds rose ${usd(d.refunds)} while gross sales ${d.gross > 0 ? "rose only " + usd(d.gross) : d.gross < 0 ? "fell " + usd(-d.gross) : "were unchanged"}.`;

  // KPI row
  $("kpi-title").textContent = `Gross sales held flat; refunds were ${(cur.refunds_cents / prev.refunds_cents).toFixed(1)}× August's level`;
  const kpi = (label, key, badWhenUp) => {
    const delta = cur[key] - prev[key];
    const cls = delta === 0 ? "flat" : (delta > 0) === badWhenUp ? "down" : "up";
    return `<div class="kpi">
      <div class="kpi-label">${label}${src(cur.source)}</div>
      <div class="kpi-pair"><span class="kpi-value" title="${cents(cur[key])}">${usd(cur[key])}</span><span class="delta ${cls}">${signed(delta)}</span></div>
      <div class="kpi-prev">${prev.label}: ${usd(prev[key])}</div>
      <div class="kpi-caption">${cur.start} to ${cur.end_exclusive} (end excluded) · ${cents(cur[key])}</div>
    </div>`;
  };
  $("kpis").innerHTML = kpi("Gross sales", "gross_cents", false) + kpi("Refunds", "refunds_cents", true) + kpi("Net sales", "net_cents", false);

  // Bridge: prev net -> change in gross -> change in refunds -> current net
  $("bridge-title").textContent = `The ${usd(d.refunds)} rise in refunds more than accounts for the ${usd(Math.abs(d.net))} drop`;
  (function bridge() {
    const steps = [
      { label: `${prev.label.split(" ")[0]} net`, from: 0, to: prev.net_cents, kind: "total" },
      { label: "Gross sales", from: prev.net_cents, to: prev.net_cents + d.gross, kind: d.gross >= 0 ? "up" : "down" },
      { label: "Refunds", from: prev.net_cents + d.gross, to: prev.net_cents + d.gross - d.refunds, kind: d.refunds > 0 ? "down" : "up" },
      { label: `${cur.label.split(" ")[0]} net`, from: 0, to: cur.net_cents, kind: "total" },
    ];
    const W = 900, H = 240, top = 28, bottom = 36, left = 8, right = 8;
    const max = Math.max(...steps.map((s) => Math.max(s.from, s.to))) * 1.08;
    const y = (v) => top + (H - top - bottom) * (1 - v / max);
    const slot = (W - left - right) / steps.length, bw = slot * 0.52;
    const color = { total: "#10141C", up: "#10B981", down: "#DC2626" };
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bridge from ${prev.label} net sales to ${cur.label} net sales">`;
    svg += `<line x1="${left}" x2="${W - right}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(16,20,28,.15)"/>`;
    steps.forEach((s, i) => {
      const x = left + slot * i + (slot - bw) / 2;
      const y1 = y(Math.max(s.from, s.to)), y2 = y(Math.min(s.from, s.to));
      const h = Math.max(y2 - y1, 2);
      svg += `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" rx="3" fill="${color[s.kind]}" opacity="${s.kind === "total" ? 0.9 : 0.85}"/>`;
      const value = s.kind === "total" ? usd(s.to) : signed(s.to - s.from);
      svg += `<text class="val" x="${x + bw / 2}" y="${y1 - 8}" text-anchor="middle">${value}</text>`;
      svg += `<text x="${x + bw / 2}" y="${H - 12}" text-anchor="middle">${s.label}</text>`;
      if (i < steps.length - 1) {
        const nx = left + slot * (i + 1) + (slot - bw) / 2;
        svg += `<line x1="${x + bw}" x2="${nx}" y1="${y(s.to)}" y2="${y(s.to)}" stroke="rgba(16,20,28,.3)" stroke-dasharray="3 3"/>`;
      }
    });
    svg += "</svg>";
    $("bridge").className = "bridge";
    $("bridge").innerHTML = svg + `<p class="footnote">Change in net = change in gross − change in refunds: ${signed(d.gross)} − ${usd(d.refunds)} = ${signed(d.net)}. Source ${src(cur.source)}</p>`;
  })();

  // Segment breakdown (follow-up)
  const rows = inv.segments.rows.map((r) => {
    const a = r[prev.key], b = r[cur.key];
    return { segment: r.segment, netPrev: a.net_cents, netCur: b.net_cents, dGross: b.gross_cents - a.gross_cents, dRefunds: b.refunds_cents - a.refunds_cents, dNet: b.net_cents - a.net_cents };
  }).sort((x, y) => x.dNet - y.dNet);
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  const worst = rows[0];
  $("segment-title").textContent = `Small customers account for ${usd(Math.abs(worst.dNet))} of the ${usd(Math.abs(d.net))} drop`;
  const tr = (r, total) => `<tr class="${total ? "total" : ""}">
      <td>${r.segment}</td><td>${usd(r.netPrev)}</td><td>${usd(r.netCur)}</td>
      <td>${signed(r.dGross)}</td><td class="${r.dRefunds > 0 ? "down" : ""}">${signed(r.dRefunds)}</td><td class="${r.dNet < 0 ? "down" : ""}">${signed(r.dNet)}</td></tr>`;
  $("segments").innerHTML = `<table>
    <thead><tr><th>Segment</th><th>Net ${prev.label.split(" ")[0]}</th><th>Net ${cur.label.split(" ")[0]}</th><th>Δ Gross</th><th>Δ Refunds</th><th>Δ Net</th></tr></thead>
    <tbody>${rows.map((r) => tr(r)).join("")}${tr({ segment: "Total", netPrev: sum("netPrev"), netCur: sum("netCur"), dGross: sum("dGross"), dRefunds: sum("dRefunds"), dNet: sum("dNet") }, true)}</tbody></table>`;
  const reconciles = sum("netCur") === cur.net_cents && sum("netPrev") === prev.net_cents;
  $("segment-note").innerHTML = `Refunds are assigned to the segment of the customer on the original order. Totals ${reconciles ? "match" : "DO NOT match"} the KPI row. Source ${src(inv.segments.source)}`;

  // Facts vs gaps
  $("facts").innerHTML = inv.facts.map((f) => `<li>${esc(f.text)}${src(f.source)}</li>`).join("");
  $("gaps").innerHTML = inv.gaps.map((g) => `<li>${esc(g)}</li>`).join("");

  // Evidence
  const failed = inv.attempts.filter((a) => a.status !== "ok").length;
  $("evidence-title").textContent = `${inv.attempts.length} queries ran, ${failed} failed and ${failed === 1 ? "was" : "were"} retried. Every figure above links to one of them.`;
  $("attempts").innerHTML = Array.from({ length: inv.max_attempts }, (_, i) =>
    `<span class="pip ${inv.attempts[i] ? inv.attempts[i].status : ""}"></span>`).join("") + `<span style="margin-left:6px">${inv.attempts.length} of ${inv.max_attempts} attempts</span>`;
  $("evidence").innerHTML = inv.attempts.map((a, i) => `
    <details class="attempt" id="${a.id}" ${i === 0 ? "open" : ""}>
      <summary><span class="attempt-id">${a.id}</span><span>${esc(a.purpose)}</span><span class="mono muted ms">${a.ms} ms · ${a.rows ? a.rows.length + " rows" : "no rows"}</span><span class="pill ${a.status}">${a.status}</span></summary>
      <div class="attempt-body">
        <pre class="sql">${esc(a.sql)}</pre>
        ${a.error ? `<div class="err">Error: ${esc(a.error)}</div>` : `<div class="table-wrap"><table><thead><tr>${a.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${a.rows.map((r) => `<tr>${r.map((v) => `<td>${typeof v === "number" ? v.toLocaleString("en-US") : esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`}
      </div>
    </details>`).join("");
  $("definitions").innerHTML = inv.definitions.map((x) => `<li>${esc(x)}</li>`).join("");

  // Source links open the matching query.
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a.src");
    if (!a) return;
    const el = document.querySelector(a.getAttribute("href"));
    if (el) el.open = true;
  });
})();
