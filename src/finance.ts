import {
  current,
  localInput,
  totals,
  type Cashout,
  type DailySales,
  type EmployeeRole,
  type Expense,
} from "./model";

export type PurchaseKind = "food" | "operating";
export type Category = PurchaseKind | "wages" | "deliveries" | "rent";
export type Metric = Category | "sales" | "costs" | "balance";
type Inputs = {
  expenses: Expense[];
  records: Cashout[];
  dailySales: Record<string, DailySales>;
  monthlyRentCents: number;
};

type EmployeePay = {
  name: string;
  roles: Set<EmployeeRole>;
  wages: number;
  deliveries: number;
  tips: number;
};

export function validMonth(value: string) {
  return /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthOffset(month: string, offset: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function daysInMonth(month: string) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.getUTCDate();
}

// Amounts stay in cents. Only the final, dimensionless ratio is rounded for display.
export function percent(amount: number, base: number) {
  if (base <= 0 || !Number.isSafeInteger(amount) || !Number.isSafeInteger(base)) return null;
  const tenths = Math.round((Math.abs(amount) * 1000) / base);
  if (amount !== 0 && !tenths) return amount > 0 ? "<0.1%" : "−<0.1%";
  return (amount < 0 ? "−" : "") + (tenths / 10).toFixed(1) + "%";
}

export function change(amount: number | null, base: number | null) {
  if (amount === null || base === null) return null;
  return { cents: amount - base, percent: percent(amount - base, base) };
}

function period(month: string, rent: number) {
  return {
    month,
    days: daysInMonth(month),
    salesDays: 0,
    shifts: 0,
    excluded: 0,
    refunds: 0,
    sales: 0,
    costs: rent,
    balance: -rent,
    rent,
    wages: 0,
    deliveries: 0,
    tips: 0,
    food: 0,
    operating: 0,
    purchases: { food: [] as Expense[], operating: [] as Expense[] },
    payroll: new Map<string, EmployeePay>(),
  };
}
export type Period = ReturnType<typeof period>;

export function purchaseCount(p: Period) {
  return p.purchases.food.length + p.purchases.operating.length;
}

// A missing source is not evidence of zero spend, or a 100% improvement.
// Headline totals still include the configured rent once, even for an empty month.
export function observed(p: Period, key: Metric): number | null {
  const variableCosts = purchaseCount(p) + p.shifts;
  switch (key) {
    case "balance":
      return p.salesDays && variableCosts ? p.balance : null;
    case "sales":
      return p.salesDays ? p.sales : null;
    case "costs":
      return variableCosts ? p.costs : null;
    case "wages":
    case "deliveries":
      return p.shifts ? p[key] : null;
    case "rent":
      return p.rent;
    default:
      return p.purchases[key].length ? p[key] : null;
  }
}

export function buildReport(month: string, today: string, data: Inputs) {
  const months = Array.from({ length: 6 }, (_, i) =>
    period(monthOffset(month, i - 5), data.monthlyRentCents),
  );
  const byMonth = new Map(months.map((p) => [p.month, p]));
  const selected = months[5];
  const previous = period(months[4].month, data.monthlyRentCents);
  const thisMonth = today.slice(0, 7);
  const day = Number(today.slice(8));
  const fullDays = selected.days;
  const partial = month === thisMonth && day < fullDays;
  if (partial) {
    selected.days = day;
    previous.days = Math.min(previous.days, day);
  }
  let future = month > thisMonth;

  // Keep full calendar months for the trend. Only the comparison period is
  // shortened when the user is looking at a month still in progress.
  function include(date: string, apply: (p: Period) => void) {
    const p = byMonth.get(date?.slice(0, 7));
    if (!p) return;
    const d = Number(date.slice(8));
    const valid =
      /^\d{4}-\d\d-\d\d$/.test(date) && d >= 1 && d <= (p === selected ? fullDays : p.days);
    if (!valid) {
      p.excluded++;
      return;
    }
    if (p === selected && date > today) future = true;
    apply(p);
    if (p.month === previous.month && d <= previous.days) apply(previous);
  }

  for (const e of data.expenses) {
    include(e.date, (p) => {
      if (!Number.isSafeInteger(e.amountCents)) {
        p.excluded++;
        return;
      }
      // Untyped purchases are food under the original record format.
      const kind = e.costType === "operating" ? "operating" : "food";
      p.purchases[kind].push(e);
      p[kind] += e.amountCents;
      if (e.amountCents < 0) p.refunds += -e.amountCents;
    });
  }
  for (const sale of Object.values(data.dailySales)) {
    include(sale.date, (p) => {
      if (
        !Number.isSafeInteger(sale.pcSalesCents) ||
        !Number.isSafeInteger(sale.onlineOrdersCents)
      ) {
        p.excluded++;
        return;
      }
      p.salesDays++;
      p.sales += sale.pcSalesCents + sale.onlineOrdersCents;
    });
  }
  for (const record of data.records) {
    const shift = current(record);
    if (!Number.isFinite(shift.start)) continue;
    include(localInput(shift.start).slice(0, 10), (p) => {
      const t = totals(shift);
      if (![t.wages, t.deliveries, t.tips, t.onlineTips, t.cashTips].every(Number.isSafeInteger)) {
        p.excluded++;
        return;
      }
      const role = shift.employeeRole || "driver";
      const row = p.payroll.get(shift.employeeId) ?? {
        name: shift.employeeName,
        roles: new Set<EmployeeRole>(),
        wages: 0,
        deliveries: 0,
        tips: 0,
      };
      row.roles.add(role);
      row.wages += t.wages;
      p.shifts++;
      p.wages += t.wages;
      if (role === "driver") {
        row.deliveries += t.deliveries;
        p.deliveries += t.deliveries;
        const tips = t.tips + t.onlineTips + t.cashTips;
        row.tips += tips;
        p.tips += tips;
      }
      p.payroll.set(shift.employeeId, row);
    });
  }
  if (future) selected.days = fullDays;
  for (const p of [...months, previous]) {
    p.costs = p.food + p.operating + p.wages + p.deliveries + p.rent;
    p.balance = p.sales - p.costs;
  }
  const comparable = !future && !selected.excluded && !months[4].excluded && !previous.excluded;
  return { selected, previous, months, partial: partial && !future, future, comparable };
}
export type Report = ReturnType<typeof buildReport>;

export type Supplier = { id: string; name: string; cents: number; count: number };
// A missing historical ID must not collide with the empty "all suppliers" filter.
// Firebase keys cannot contain #.
export const supplierId = (e: Expense) => e.companyId || "#" + (e.companyName || "");

export function suppliers(entries: Expense[]) {
  const byId = new Map<string, Supplier>();
  for (const e of entries) {
    const id = supplierId(e);
    const row = byId.get(id) ?? {
      id,
      name: e.companyName?.trim() || "Unknown supplier",
      cents: 0,
      count: 0,
    };
    row.cents += e.amountCents;
    row.count++;
    byId.set(id, row);
  }
  return [...byId.values()].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
}
