import { describe, expect, it } from "vitest";
import {
  buildReport,
  change,
  monthOffset,
  observed,
  percent,
  suppliers,
  validMonth,
} from "../src/finance";
import { ledger, overview, payroll, purchases, trends } from "../src/expenses";
import { type Cashout, type DailySales, type Expense } from "../src/model";

const day = "2026-11-12";
const start = new Date(day + "T10:00").getTime();
const audit = { createdAt: start, createdBy: "preview" };
const driver: Cashout = {
  ...audit,
  id: "driver",
  employeeName: "Alex",
  employeeId: "alex",
  employeeRole: "driver",
  start,
  end: start + 8 * 3600000,
  rateCents: 2500,
  deliveries: { a: 5000 },
  tips: { b: 1200 },
  onlineTips: { c: { billNumber: "10", amountCents: 125 } },
};

function expense(
  companyId: string,
  amountCents: number,
  costType?: Expense["costType"],
  date = day,
): Expense {
  return {
    ...audit,
    date,
    companyId,
    companyName: companyId,
    amountCents,
    id: companyId + "-" + date,
    costType,
  };
}
function sale(date = day, pcSalesCents = 100000, onlineOrdersCents = 25000): DailySales {
  return {
    date,
    pcSalesCents,
    onlineOrdersCents,
    cloverGrossCents: 9999,
    onlineReceivableCents: 4444,
    updatedAt: start,
    updatedBy: "preview",
  };
}
const data = {
  monthlyRentCents: 35000,
  records: [driver],
  dailySales: { [day]: sale() },
  expenses: [
    expense("Dairy", 18000),
    expense("Mill", 12000, "food"),
    expense("Dairy", 10000, "operating"),
  ],
};
const report = (input: Partial<Parameters<typeof buildReport>[2]> = {}) =>
  buildReport("2026-11", "2026-12-17", { ...data, ...input });

describe("monthly finances", () => {
  it("reproduces the $1,000 example with independent cost and sales denominators", () => {
    const r = report(),
      p = r.selected;
    expect(p).toMatchObject({
      food: 30000,
      operating: 10000,
      wages: 20000,
      deliveries: 5000,
      rent: 35000,
      costs: 100000,
      sales: 125000,
      balance: 25000,
      tips: 1325,
    });
    expect(
      [p.food, p.operating, p.wages, p.deliveries, p.rent].map((n) => percent(n, p.costs)),
    ).toEqual(["30.0%", "10.0%", "20.0%", "5.0%", "35.0%"]);
    expect(percent(p.costs, p.sales)).toBe("80.0%");
    const html = overview(r, "both");
    for (const text of [
      "$1,000.00",
      "$250.00",
      "80.0%",
      "of recorded sales",
      "tracked operating costs",
      "rent setting",
      "all six months",
    ])
      expect(html).toContain(text);
    expect(report({ records: [{ ...driver, tips: {}, onlineTips: {} }] }).selected).toMatchObject({
      costs: 100000,
      balance: 25000,
      tips: 0,
    });
  });

  it("uses source sales only and never divides by absent or nonpositive sales", () => {
    for (const dailySales of [{}, { [day]: sale(day, 0, 0) }, { [day]: sale(day, -1, 0) }]) {
      const r = report({ dailySales });
      expect(percent(r.selected.costs, r.selected.sales)).toBeNull();
      expect(overview(r, "both")).toContain("Cost ratio unavailable");
      expect(overview(r, "both")).not.toMatch(/Infinity|NaN/);
    }
    expect(observed(report({ dailySales: {} }).selected, "sales")).toBeNull();
    expect(observed(report({ dailySales: { [day]: sale(day, 0, 0) } }).selected, "sales")).toBe(0);
  });

  it("keeps actual cents, including credits, but suppresses misleading slices", () => {
    const r = report({
      expenses: [expense("A", 277), expense("B", -200), expense("Box", -250, "operating")],
    });
    expect(r.selected).toMatchObject({
      food: 77,
      operating: -250,
      refunds: 450,
      costs: 59827,
      balance: 65173,
    });
    expect(overview(r, "both")).not.toContain('class="donut"');
    expect(purchases(r, "food", {}, day, "")).not.toContain('class="donut"');
    expect(purchases(r, "food", {}, day, "")).toContain("-$2.00");
    const netZero = report({
      expenses: [expense("A", 20), expense("B", -20)],
      records: [],
      monthlyRentCents: 0,
    });
    expect(netZero.selected.costs).toBe(0);
    expect(overview(netZero, "both")).not.toContain('class="donut"');
    expect(purchases(netZero, "food", {}, day, "")).not.toMatch(/Infinity|NaN|class="donut"/);
    expect(overview(netZero, "both")).toContain("0.0% of recorded sales");
  });

  it("includes a supplier's net credit against its own orders", () => {
    const r = report({
      expenses: [expense("A", 1000), expense("A", -500, "food", "2026-11-14"), expense("B", 1500)],
    });
    expect(suppliers(r.selected.purchases.food)[1]).toMatchObject({
      id: "A",
      cents: 500,
      count: 2,
    });
    expect(purchases(r, "food", {}, day, "A")).toContain("25.0%");
  });

  it("uses separate supplier denominators, including untyped historic food purchases", () => {
    const r = report();
    const food = purchases(r, "food", {}, day, "");
    expect(food).toContain("Share of $300.00 in food costs");
    expect(food).toContain("60.0%");
    expect(food).toContain("40.0%");
    expect(purchases(r, "operating", {}, day, "")).toContain("100.0%");
    const orders = ledger(r, "food", "Dairy");
    expect(orders).toContain("1 of 2 entries");
    expect(orders).toContain("$180.00");
    expect(orders).not.toContain("$100.00");
  });

  it("groups by stable company ID, escapes names, and keeps the long tail filterable", () => {
    const entries = Array.from({ length: 8 }, (_, i) => expense("co" + i, 800 - i));
    entries[0].companyName = entries[1].companyName = "<Cafe & Co>";
    const r = report({ expenses: entries });
    expect(suppliers(entries)).toHaveLength(8);
    const html = purchases(r, "food", {}, day, "");
    expect(html).toContain("Other suppliers (3)");
    expect(html).toContain('data-supplier="co7"');
    expect(html).not.toContain("<Cafe & Co>");
    expect(html).toContain("&lt;Cafe &amp; Co&gt;");
    expect(ledger(r, "food", "co7")).toContain("$7.93");
  });

  it("keeps rent in each month but excludes empty sources from comparisons and chart bars", () => {
    const r = report({ expenses: [], records: [], dailySales: {} });
    expect(r.selected).toMatchObject({ sales: 0, costs: 35000, balance: -35000 });
    expect(r.months.every((p) => p.rent === 35000)).toBe(true);
    expect(observed(r.previous, "costs")).toBeNull();
    expect(trends(r, "both")).not.toContain('class="bar ');
    expect(overview(r, "both")).toContain("No daily sales recorded");
    const higher = report({ monthlyRentCents: 45000 });
    expect(higher.selected.costs).toBe(110000);
    expect(higher.previous.costs).toBe(45000);
  });

  it("uses the corrected shift's local start month, original rate and driver fee sources", () => {
    const corrected = {
      ...driver,
      deliveries: { a: 100 },
      tips: { b: { billNumber: "123", amountCents: 333, deliveryFeeCents: 200 } },
      onlineTips: { c: { billNumber: "234", amountCents: 100, deliveryFeeCents: 150 } },
      cashDeliveries: {
        one: {
          billNumber: "1",
          billTotalCents: 2200,
          deliveryFeeCents: 50,
          cashCollectedCents: 2600,
          changeGivenCents: 100,
        },
      },
      reason: "Check",
      editedAt: 20,
      editedBy: "test",
    };
    const record = {
      ...driver,
      start: new Date("2026-10-01T10:00").getTime(),
      corrections: { a: corrected, b: { ...corrected, rateCents: 100, editedAt: 10 } },
    };
    const r = report({ records: [record] });
    expect(r.previous.shifts).toBe(0);
    expect(r.selected).toMatchObject({ wages: 20000, deliveries: 500, tips: 733, costs: 95500 });
  });

  it("includes all roles without hiding a multi-role employee's delivery pay", () => {
    const cook: Cashout = {
      ...driver,
      id: "cook",
      employeeRole: "cook",
      deliveries: {},
      tips: {},
      onlineTips: {},
      rateCents: 1250,
    };
    const p = report({ records: [cook, driver] }).selected;
    expect(p).toMatchObject({ wages: 30000, deliveries: 5000, tips: 1325 });
    expect(payroll(p)).toContain("Cook, Driver");
    expect(payroll(p)).toContain("$350.00");
  });
});

describe("period comparisons", () => {
  it("matches elapsed days, keeping full historic months in the six-month trend", () => {
    const input = {
      ...data,
      expenses: [
        ...data.expenses,
        expense("A", 100, "food", "2026-12-01"),
        expense("B", 99, "food", "2026-11-18"),
      ],
    };
    const r = buildReport("2026-12", "2026-12-17", input);
    expect(r.partial).toBe(true);
    expect(r.previous.days).toBe(17);
    expect(r.previous.food).toBe(30000);
    expect(r.months[4].food).toBe(30099);
    expect(overview(r, "food")).toContain("Dec 1–17 vs Nov 1–17");
    expect(r.months.map((m) => m.month)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(report().previous.days).toBe(31);
  });

  it("handles leap days and calendar year boundaries", () => {
    expect(monthOffset("2026-01", -1)).toBe("2025-12");
    expect(monthOffset("2026-12", 1)).toBe("2027-01");
    expect(buildReport("2024-03", "2024-03-30", data).previous.days).toBe(29);
    for (const invalid of ["", "bad", "2026-13", "2026-00", "2026-1"])
      expect(validMonth(invalid)).toBe(false);
  });

  it("retains future entries in totals but disables misleading comparisons", () => {
    const r = buildReport("2026-11", "2026-11-10", data);
    expect(r.future).toBe(true);
    expect(r.comparable).toBe(false);
    expect(r.selected.costs).toBe(100000);
    expect(overview(r, "both")).toContain("Comparisons paused");
  });

  it("rejects invalid cents and invalid days from totals, with a visible warning", () => {
    const r = report({
      expenses: [
        ...data.expenses,
        expense("Bad", 1.2),
        expense("Unknown", 100, "food", "2026-11-31"),
      ],
      dailySales: { [day]: sale(day, NaN, 100) },
    });
    expect(r.selected).toMatchObject({ costs: 100000, excluded: 3, sales: 0 });
    expect(overview(r, "both")).toContain("Skipped 3 invalid records");
    expect(r.comparable).toBe(false);
  });

  it("rounds at display time and only reports percentage changes from a positive base", () => {
    expect(change(12345, 10000)).toEqual({ cents: 2345, percent: "23.5%" });
    expect(change(20, 0)).toEqual({ cents: 20, percent: null });
    expect(change(20, -10)).toEqual({ cents: 30, percent: null });
    expect(change(0, 40)).toEqual({ cents: -40, percent: "−100.0%" });
    expect(change(50, null)).toBeNull();
    expect(percent(0, 0)).toBeNull();
    expect(percent(1, 100000)).toBe("<0.1%");
  });
});

describe("drilldown safeguards", () => {
  it("keeps an unassigned supplier separate from the all-suppliers filter", () => {
    const missing = { ...expense("Unassigned", 100), companyId: "" };
    const r = report({ expenses: [missing, expense("Other", 700)] });
    const id = suppliers([missing])[0].id;
    expect(id).not.toBe("");
    expect(ledger(r, "food", "")).toContain("2 of 2 entries");
    expect(ledger(r, "food", id)).toContain("1 of 2 entries");
  });

  it("draws a credit below the zero line and distinguishes it from missing months", () => {
    const r = report({ expenses: [expense("Credit", -5000, "operating")] });
    const html = trends(r, "operating");
    expect(html).toContain("bar series-0 negative");
    expect(html).toContain("-$50.00");
    expect(html.match(/class="no-bar"/g)).toHaveLength(5);
    expect(trends(r, "rent")).toContain("applies to all six months");
  });

  it("compares the selected supplier only against its own earlier orders of the same kind", () => {
    const r = report({
      expenses: [
        ...data.expenses,
        expense("Dairy", 12000, "food", "2026-10-12"),
        expense("Dairy", 7300, "operating", "2026-10-08"),
      ],
    });
    const html = ledger(r, "food", "Dairy");
    expect(html).toContain("+$60.00");
    expect(html).toContain("+50.0%");
    expect(html).toContain("from $120.00");
    expect(ledger(r, "food", "Mill")).toContain("No comparable entries");
  });
});
