import {
  change,
  observed,
  percent,
  purchaseCount,
  supplierId,
  suppliers,
  type Category,
  type Metric,
  type Period,
  type PurchaseKind,
  type Report,
} from "./finance";
import { money, type Company } from "./model";
import { esc, icon } from "./ui";

const tabs = {
  overview: "Overview",
  sales: "Sales",
  suppliers: "Food costs",
  operating: "Operating expenses",
  payroll: "Payroll",
  settings: "Settings",
};
export type ExpenseTab = keyof typeof tabs;
const categories = [
  { key: "food", label: "Food", tab: "suppliers" },
  { key: "wages", label: "Hourly pay", tab: "payroll" },
  { key: "rent", label: "Rent", tab: "settings" },
  { key: "operating", label: "Operating expenses", tab: "operating" },
  { key: "deliveries", label: "Delivery pay", tab: "payroll" },
] as const;
const labels = { sales: "Recorded sales", costs: "Operating costs", balance: "Amount left" };
export type Trend = "both" | Category | "balance";
const monthName = (month: string, year = false) =>
  new Date(month + "-01T12:00:00").toLocaleDateString("en-CA", {
    month: "short",
    year: year ? "numeric" : undefined,
  });
const count = (n: number, singular: string) => `${n} ${singular}${n === 1 ? "" : "s"}`;

export function finances(month: string, active: ExpenseTab, content: string) {
  const buttons = Object.entries(tabs).map(
    ([id, label]) =>
      `<button data-action="expense-tab" data-tab="${id}" ${id === active ? 'class="active" aria-current="page"' : ""}>${id === "operating" ? 'Operating<span class="long-label"> expenses</span>' : label}</button>`,
  );
  return `<div class="intro expenses-intro">
      <div><div class="eyebrow">Management</div><h1>Business finances</h1></div>
      <div class="month-picker">
        <button data-action="move-month" data-offset="-1" aria-label="Previous month">${icon("previous")}</button>
        <input id="expense-month" aria-label="Viewing month" type="month" value="${esc(month)}" required>
        <button data-action="move-month" data-offset="1" aria-label="Next month">${icon("next")}</button>
      </div>
    </div>
    <nav class="expense-tabs" aria-label="Expense sections">${buttons.join("")}</nav>
    <div class="expense-panel" id="expense-panel" tabindex="-1" role="region" aria-label="${tabs[active]} for ${monthName(month, true)}">${content}</div>`;
}

function comparisonLabel({ selected, previous, partial }: Report) {
  const crossesYear = selected.month.slice(0, 4) !== previous.month.slice(0, 4);
  const range = (p: Period) =>
    `${monthName(p.month)} ${p.days === 1 ? "1" : "1–" + p.days}${crossesYear ? ", " + p.month.slice(0, 4) : ""}`;
  return partial
    ? `${range(selected)} vs ${range(previous)}`
    : `${monthName(selected.month, true)} vs ${monthName(previous.month, true)}`;
}

function delta(value: ReturnType<typeof change>) {
  if (!value) return '<span class="no-delta">No comparable entries</span>';
  if (!value.cents) return "No change";
  return `<b>${value.cents > 0 ? "+" : ""}${money(value.cents)}</b>${value.percent ? ` (${value.cents > 0 ? "+" : ""}${esc(value.percent)})` : ""}`;
}

function metrics(report: Report) {
  const { selected: p, previous, comparable } = report;
  const blocks = (["sales", "costs", "balance"] as const).map((key) => {
    const difference = comparable ? change(observed(p, key), observed(previous, key)) : null;
    return `<div class="metric ${key} ${key === "balance" && p.balance < 0 ? "loss" : ""}">
      <div class="metric-name">${icon(key)}${labels[key]}${key === "balance" ? " after tracked costs" : ""}</div>
      <strong>${money(p[key])}</strong>
      <span class="metric-change">${delta(difference)}</span></div>`;
  });
  const context = report.future
    ? "Includes future dates · Comparisons paused"
    : comparisonLabel(report);
  const days = `${p.salesDays}/${p.days} days with sales entries`;
  return `<div class="period-context"><b>${context}</b>
    <span>${days} · ${count(purchaseCount(p), "purchase")} · ${count(p.shifts, "shift")}</span></div>
    <section aria-label="Monthly totals" class="metrics card">${blocks.join("")}</section>`;
}

const colors = ["#a83326", "#354f7a", "#e9ac39", "#d1754d", "#856185", "#777382"];
const dot = (index: number) =>
  `<i class="dot" aria-hidden="true" style="background:${colors[index]}"></i>`;

// Geometry is decorative. The adjacent buttons provide exact values and
// percentages, including small slices that would be difficult to target.
function donut(parts: number[], total: number, center: string, caption: string) {
  if (total <= 0 || parts.some((n) => n < 0)) return "";
  let used = 0;
  const arcs = parts.map((amount, i) => {
    if (!amount) return "";
    const width = (amount / total) * 100;
    const gap = amount === total ? 0 : Math.min(0.52, width / 8);
    const arc = `<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="${colors[i]}" stroke-width="19"
      stroke-dasharray="${width - gap} ${100 - width + gap}" stroke-dashoffset="${-used - gap / 2}"/>`;
    used += width;
    return arc;
  });
  return `<div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true">${arcs.join("")}</svg>
    <div><strong>${esc(center)}</strong><span>${esc(caption)}</span></div></div>`;
}

function costMix(p: Period) {
  const parts = categories.map((c) => p[c.key]);
  const share = percent(p.costs, p.sales);
  const fits = share && share.length <= 7;
  const ring = donut(
    parts,
    p.costs,
    fits ? share : share ? "Costs" : "—",
    fits ? "of recorded sales" : share ? "by category" : "No sales ratio",
  );
  const ratioNote = !share
    ? "Cost ratio unavailable without positive recorded sales. "
    : ring && fits
      ? ""
      : `Costs are ${esc(share)} of recorded sales. `;
  const rows = categories.map(
    ({ key, label, tab }, i) =>
      `<button class="breakdown-row" data-action="expense-tab" data-tab="${tab}">
      ${dot(i)}<span>${label}</span><strong>${money(p[key])}</strong>
      <span class="share">${ring ? esc(percent(p[key], p.costs)) : "—"}</span>${icon("next")}</button>`,
  );
  return `<section class="card mix">
      <h2>Cost breakdown</h2>
      <p class="subtle">${ring ? `Share of ${money(p.costs)} in tracked operating costs` : "Shares are hidden for a zero total or net credit."}</p>
      <div class="breakdown ${ring ? "" : "no-ring"}">${ring}<div class="breakdown-list">${rows.join("")}</div></div>
      <div class="card-foot">${ratioNote}Hourly pay uses the rate saved with each shift. Tips are excluded.</div>
    </section>`;
}

function trendChart(months: Period[], keys: Metric[], names: string[], partial: boolean) {
  const points = months.map((p) => keys.map((key) => observed(p, key)));
  const values = points.flat().filter((x): x is number => x !== null);
  if (!values.length)
    return '<div class="empty">No entries for this trend in the last six months.</div>';
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  // Choose readable tick intervals in cents, always including a real zero line.
  const rough = Math.max((high - low) / 4, 1);
  const scale = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => Math.ceil(n * scale)).find((n) => n >= rough)!;
  const bottom = Math.floor(low / step) * step;
  const top = high === low ? step : Math.ceil(high / step) * step;
  const position = (n: number) => ((n - bottom) / (top - bottom)) * 100;
  const tick = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    notation: "compact",
    maximumFractionDigits: 2,
  });
  const lines = [];
  for (let value = bottom; value <= top; value += step) {
    lines.push(
      `<div class="guide ${value === 0 ? "baseline" : ""}" style="bottom:${position(value)}%"><span>${tick.format(value / 100)}</span></div>`,
    );
  }
  const columns = months.map((p, i) => {
    const values = points[i]
      .map((n, j) => `${names[j]} ${n === null ? "unavailable" : money(n)}`)
      .join(", ");
    const name = monthName(p.month, true) + (i === 5 && partial ? ` through day ${p.days}` : "");
    return `<button data-action="report-month" data-month="${p.month}" aria-label="View ${name}, ${values}" title="${name} · ${values}">
      ${points[i]
        .map((v, j) =>
          v === null
            ? ""
            : `<i aria-hidden="true" class="bar series-${j} ${v < 0 ? "negative" : ""}"
        style="bottom:${position(Math.min(0, v))}%;height:${Math.abs(position(v) - position(0))}%"></i>`,
        )
        .join("")}
      ${points[i].every((v) => v === null) ? '<span class="no-bar">—</span>' : ""}
      <span class="axis-month">${monthName(p.month)}${i === 5 && partial ? "*" : ""}</span></button>`;
  });
  const rows = months.map(
    (p, i) => `<tr><th scope="row">${monthName(p.month, true)}${i === 5 && partial ? "*" : ""}</th>
    ${points[i].map((n) => `<td>${n === null ? "—" : money(n)}</td>`).join("")}</tr>`,
  );
  return `<div class="plot"><div aria-hidden="true">${lines.join("")}</div><div class="columns">${columns.join("")}</div></div>
    <details class="trend-data"><summary>Monthly figures</summary>
      <div class="table-wrap"><table><thead><tr><th>Month</th>${names.map((n) => `<th>${n}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>
      <p class="subtle">A dash means no source entries.${keys.includes("costs") ? " Months with rent alone have no cost bar." : ""}</p>
    </details>`;
}

export function trends(report: Report, trend: Trend) {
  const options = [
    { key: "both", label: "Sales & costs" },
    ...categories,
    { key: "balance", label: "Amount left" },
  ];
  const keys: Metric[] = trend === "both" ? ["sales", "costs"] : [trend];
  const names =
    trend === "both" ? ["Sales", "Costs"] : [options.find((o) => o.key === trend)!.label];
  return `<section class="card trends">
    <div class="row"><h2>Six-month trend</h2>
      <select id="trend-metric" aria-label="Trend measure">${options.map((o) => `<option value="${o.key}" ${o.key === trend ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></div>
    <div class="legend">${names.map((name, j) => `<span><i class="dot series-${j}" aria-hidden="true"></i>${name}</span>`).join("")}
    ${report.partial ? `<span>* ${monthName(report.selected.month)} 1–${report.selected.days}</span>` : ""}</div>
    ${trendChart(report.months, keys, names, report.partial)}
    <span class="rent-basis">The current rent setting of ${money(report.selected.rent)} applies to all six months.</span>
  </section>`;
}

function insight(report: Report) {
  const { selected: p, previous, comparable } = report;
  const changes = categories
    .filter((c) => c.key !== "rent")
    .map((c) => ({
      ...c,
      diff: comparable ? change(observed(p, c.key), observed(previous, c.key)) : null,
    }))
    .filter((c) => c.diff?.cents)
    .sort((a, b) => Math.abs(b.diff!.cents) - Math.abs(a.diff!.cents));
  const largest = changes[0];
  let heading = "",
    body = "",
    tab: ExpenseTab = "sales",
    action = "Review sales";
  if (!p.salesDays || (!purchaseCount(p) && !p.shifts)) {
    heading = !p.salesDays ? "No daily sales recorded" : "Only fixed costs are included";
    body = !p.salesDays
      ? "Enter PC sales and online orders before using the balance."
      : "Check supplier orders and staff shifts before using the balance.";
    if (p.salesDays) {
      tab = "suppliers";
      action = "Review food costs";
    }
  } else if (largest) {
    const { key, diff } = largest;
    heading = `${largest.label} · ${delta(diff)}`;
    body = "Largest change among categories recorded in both periods.";
    tab = largest.tab;
    action = "Review " + tabs[tab].toLowerCase();
    if (key === "food" || key === "operating") {
      const top = suppliers(p.purchases[key])[0];
      const share = percent(top.cents, p[key]);
      if (share && top.cents > 0 && !p.refunds)
        body += ` ${esc(top.name)} accounts for ${esc(share)} of this category.`;
    }
  } else if (purchaseCount(p) && !p.refunds) {
    const kind = p.food >= p.operating ? "food" : "operating";
    const top = suppliers(p.purchases[kind])[0];
    const type = kind === "food" ? "food costs" : "operating expenses";
    const share = top && percent(top.cents, p[kind]);
    heading = "Review " + type;
    body = share
      ? `${esc(top.name)} accounts for ${esc(share)} of recorded ${type} across ${count(top.count, "order")}. Check the order dates and totals.`
      : "Check supplier entries before relying on this balance.";
    tab = kind === "food" ? "suppliers" : "operating";
    action = "Review orders";
  } else {
    heading = "Check recorded sales";
    body = `PC sales plus online orders cover ${p.salesDays} of ${p.days} calendar days. Check the daily payment differences.`;
  }
  const direction =
    largest?.diff && p.salesDays ? (largest.diff.cents < 0 ? "falling" : "rising") : "";
  return `<section class="review-note ${direction}">${icon(direction ? "insight" : "info")}<div><h2>${heading}</h2><p>${body}</p></div>
    <button data-action="expense-tab" data-tab="${tab}">${action}${icon("arrow")}</button></section>`;
}

export function overview(report: Report, trend: Trend) {
  const { selected: p, previous } = report;
  const notes = [];
  if (p.refunds) notes.push(`Net purchases include ${money(p.refunds)} in credits.`);
  if (p.excluded) notes.push(`Skipped ${count(p.excluded, "invalid record")}.`);
  if (report.months[4].excluded)
    notes.push("The previous month contains invalid records. Comparisons are paused.");
  if (p.salesDays < p.days || (!report.future && previous.salesDays < previous.days)) {
    notes.push(
      `Sales coverage is ${p.salesDays}/${p.days} days${report.future ? "" : ` vs ${previous.salesDays}/${previous.days} days`}. Unrecorded days can affect the balance and comparisons.`,
    );
  }
  return `${metrics(report)}
    ${notes.length ? `<p class="coverage">${icon("info")}${notes.join(" ")}</p>` : ""}
    <div class="analysis-grid">${costMix(p)}${trends(report, trend)}${insight(report)}</div>
    <p class="basis">All amounts in CAD. Amount left = recorded PC sales + online orders − tracked operating costs. Changes use the previous period as the base.</p>`;
}

function purchaseForm(kind: PurchaseKind, companies: Record<string, Company>, today: string) {
  const food = kind === "food",
    prefix = food ? "expense" : "operating";
  const options = Object.entries(companies)
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
    .map(([id, company]) => `<option value="${esc(id)}">${esc(company.name)}</option>`)
    .join("");
  return `<section class="card purchase-form">
    <h2>${food ? "Add food order" : "Add operating expense"}</h2>
    ${food ? "" : '<p class="subtle">Use for non-food purchases such as packaging, cleaning supplies, repairs and utilities.</p>'}
    <form data-form="expense">
      <input type="hidden" name="costType" value="${kind}">
      <label for="${prefix}-company">${food ? "Food supplier" : "Company"}</label>
      <select id="${prefix}-company" name="companyId" required><option value="">Select company</option>${options}</select>
      <div class="fields">
        <div><label for="${prefix}-date">${food ? "Order date" : "Expense date"}</label>
          <input id="${prefix}-date" name="date" type="date" value="${today}" required></div>
        <div><label for="${prefix}-amount">${food ? "Total ordered" : "Amount paid"} (CAD)</label>
          <input id="${prefix}-amount" name="amount" inputmode="decimal" placeholder="0.00" required></div>
      </div>
      <button class="primary wide" type="submit">${food ? "Save food cost" : "Save operating expense"}</button>
    </form>
    <form data-form="company"><label for="company-name">${food ? "Add supplier company" : "Add a new company"}</label>
      <div class="entry-input"><input id="company-name" name="name" maxlength="100" placeholder="Company name" required>
        <button type="submit">Add</button></div>
    </form>
  </section>`;
}

function supplierMix(report: Report, kind: PurchaseKind, filter: string) {
  const { selected: p, previous } = report;
  const entries = p.purchases[kind],
    rows = suppliers(entries);
  const total = p[kind],
    label = kind === "food" ? "food costs" : "operating expenses";
  const diff = report.comparable ? change(observed(p, kind), observed(previous, kind)) : null;
  const title = kind === "food" ? "Food cost by company" : "Operating expenses by company";
  if (!entries.length)
    return `<section class="card"><h2>${title}</h2><div class="empty">No ${label} entered for this month.</div></section>`;

  // Limit ring segments, never the number of suppliers or available records.
  const shown = rows.slice(0, 5),
    rest = rows.slice(5);
  const others = rest.reduce((sum, row) => sum + row.cents, 0);
  const shares = total > 0 && rows.every((row) => row.cents >= 0);
  const share = (value: number) => (shares ? esc(percent(value, total)) : "—");
  const ring = shares
    ? donut(
        [...shown.map((s) => s.cents), others],
        total,
        String(rows.length),
        rows.length === 1 ? "supplier" : "suppliers",
      )
    : "";
  const rowButton = (row: (typeof rows)[number], i: number) =>
    `<button class="breakdown-row" data-action="supplier-detail" data-supplier="${esc(row.id)}" aria-controls="order-ledger" aria-pressed="${row.id === filter}">
      ${dot(i)}<span>${esc(row.name)}</span><strong>${money(row.cents)}</strong><span class="share">${share(row.cents)}</span>${icon("next")}</button>`;
  const extra = rest.length
    ? `<details><summary class="breakdown-row">${dot(5)}<span>Other suppliers (${rest.length})</span>
    <strong>${money(others)}</strong><span class="share">${share(others)}</span>${icon("next")}</summary>
    ${rest.map((r) => rowButton(r, 5)).join("")}</details>`
    : "";
  return `<section class="card supplier-mix"><h2>${title}</h2>
    <p class="subtle">Share of ${money(total)} in ${label} · ${entries.length} ${entries.length === 1 ? "entry" : "entries"}</p>
    <div class="breakdown ${ring ? "" : "no-ring"}">${ring}<div class="breakdown-list">${shown.map(rowButton).join("")}${extra}</div></div>
    ${shares ? "" : '<p class="subtle">Shares are hidden when the total is zero or a supplier has a net credit.</p>'}
    <div class="card-foot">${entries.some((e) => e.amountCents < 0) ? "Totals include credits. " : ""}${report.future ? "Includes future dates" : `${comparisonLabel(report)} · ${delta(diff)}`}
      <br>Select a supplier to filter the entries below.</div>
  </section>`;
}

export function ledger(report: Report, kind: PurchaseKind, filter = "") {
  const { selected: p, previous } = report;
  const all = p.purchases[kind];
  const list = suppliers(all);
  const supplier = list.find((s) => s.id === filter);
  const selected = supplier ? all.filter((e) => supplierId(e) === supplier.id) : all;
  const prior = supplier && suppliers(previous.purchases[kind]).find((s) => s.id === supplier.id);
  const difference =
    report.comparable && supplier && prior ? change(supplier.cents, prior.cents) : null;
  const name = kind === "food" ? "Food orders" : "Operating expenses";
  const filterOptions = list.map(
    (s) =>
      `<option value="${esc(s.id)}" ${s.id === supplier?.id ? "selected" : ""}>${esc(s.name)}</option>`,
  );
  const rows = selected.map(
    (e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.companyName || "Unknown supplier")}</td>
    <td><strong>${money(e.amountCents)}</strong></td><td><button data-action="delete-expense" data-id="${esc(e.id)}"
      aria-label="Delete ${esc(e.companyName)} ${money(e.amountCents)} on ${esc(e.date)}">Delete</button></td></tr>`,
  );
  return `<section id="order-ledger" class="card ledger">
    <div class="row"><div><h2>${name} for ${monthName(p.month, true)}</h2>
      <span class="subtle" role="status">${selected.length} of ${all.length} ${all.length === 1 ? "entry" : "entries"} · <b>${money(supplier?.cents ?? p[kind])}</b></span></div>
      ${list.length ? `<select aria-label="Filter by supplier" id="supplier-filter"><option value="">All suppliers</option>${filterOptions.join("")}</select>` : ""}
    </div>
    ${
      supplier
        ? `<div class="supplier-result"><div><strong>${esc(supplier.name)}</strong> · ${money(supplier.cents)}
      ${report.future ? "" : `<br>${comparisonLabel(report)} · ${delta(difference)}${prior ? ` from ${money(prior.cents)}` : ""}`}</div>
      <button data-action="supplier-detail" data-supplier="">Clear filter</button></div>`
        : ""
    }
    ${
      rows.length
        ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Company</th><th>Total</th><th><span class="sr-only">Action</span></th></tr></thead>
      <tbody>${rows.join("")}</tbody></table></div>`
        : `<div class="empty">No ${name.toLowerCase()} entered for this month.</div>`
    }
  </section>`;
}

export function purchases(
  report: Report,
  kind: PurchaseKind,
  companies: Record<string, Company>,
  today: string,
  filter: string,
) {
  return `<div class="purchase-grid">${purchaseForm(kind, companies, today)}${supplierMix(report, kind, filter)}</div>${ledger(report, kind, filter)}`;
}

export function payroll(p: Period) {
  const rows = [...p.payroll.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => {
      const driver = row.roles.has("driver");
      const roles = [...row.roles].map((role) => role[0].toUpperCase() + role.slice(1)).join(", ");
      return `<tr><td><strong>${esc(row.name)}</strong></td><td>${roles}</td><td>${money(row.wages)}</td>
      <td>${driver ? money(row.deliveries) : "—"}</td><td>${driver ? money(row.tips) : "—"}</td></tr>`;
    });
  return `<section class="card"><div class="row"><div><h2>Employee pay for ${monthName(p.month, true)}</h2>
      <p class="subtle">Operating costs include hourly pay and driver delivery pay. Tips remain separate.</p></div>
      <span class="pill">Employee cost ${money(p.wages + p.deliveries)}</span></div>
    ${
      rows.length
        ? `<div class="table-wrap"><table><thead><tr><th>Employee</th><th>Role</th><th>Hourly pay</th><th>Delivery pay</th><th>Tips</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
      <tfoot><tr><th colspan="2">Monthly totals</th><td>${money(p.wages)}</td><td>${money(p.deliveries)}</td><td>${money(p.tips)}</td></tr></tfoot></table></div>`
        : '<div class="empty">No employee cash-outs for this month.</div>'
    }</section>`;
}
