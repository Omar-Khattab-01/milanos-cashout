export const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

const icons = {
  receipt: '<path d="M5 21V3l3 1.5L12 3l4 1.5L19 3v18l-3-1.5L12 21l-4-1.5L5 21ZM9 9h6m-6 5h4"/>',
  cash: '<path d="M3 7h18v12H3zM6 4h12M6 13h.1m11.8 0h.1"/><circle cx="12" cy="13" r="2.6"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h5m4-4v5l3 2"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1c0-6 14-6 14 0v1M16 5a3.5 3.5 0 0 1 0 6.5m2 3c3 1 4 2 4 5"/>',
  expenses: '<path d="M4 20v-6m8 6V9m8 11V4"/>',
  box: '<path d="m3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10M8 5l9 5"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  previous: '<path d="m15 5-7 7 7 7"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  sales:
    '<path d="M4 10v10h16V10M2 10l2-6h16l2 6q-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0ZM9 20v-5h6v5"/>',
  costs: '<path d="M5 7h14l2 14H3L5 7Zm4 2V6a3 3 0 1 1 6 0v3"/>',
  balance: '<path d="m4 6 13-3v4M3 8q0-1 1-1h16v13H5q-2 0-2-2V8Zm17 3h-5a2.5 2.5 0 1 0 0 5h5"/>',
  insight: '<path d="m3 17 6-6 4 4 8-9m-7 0h7v7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
export const icon = (name: keyof typeof icons) =>
  `<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;

const sections = [
  ["cashout", "Cash-out", "receipt"],
  ["store-cash", "Store Cash", "cash"],
  ["history", "History", "history"],
  ["employees", "Employees", "team"],
  ["expenses", "Expenses", "expenses"],
  ["inventory", "Inventory", "box"],
  ["schedule", "Schedule", "calendar"],
] as const;

export function header(view: string) {
  const buttons = sections.map(([id, name, glyph]) => {
    const action = id === "cashout" || id === "store-cash" ? id + "-nav" : "protected-nav";
    return `<button data-action="${action}" data-view="${id}" ${view === id ? 'class="active" aria-current="page"' : ""}>${icon(glyph)}${name}</button>`;
  });
  return `<a class="skip" href="#main">Skip to content</a>
    <header class="desk-header"><div class="desk-bar">
      <div class="brand">
        <svg width="44" height="44" viewBox="0 0 48 48" aria-hidden="true" class="brand-mark">
          <circle cx="24" cy="24" r="23" fill="#ffe2a1"/>
          <circle cx="24" cy="24" r="20" fill="none" stroke="#8e2925" stroke-width=".9" stroke-dasharray="2.3 2.1"/>
          <g transform="rotate(26 24 24)" stroke="#681c23" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" fill="none">
            <path d="M10 15Q24 5 38 15L24 39ZM12 19Q24 11 36 19"/>
            <g fill="#9d2f22" stroke="none"><circle cx="20" cy="21" r="2.4"/><circle cx="28" cy="23" r="2.4"/><circle cx="23" cy="29" r="2"/></g>
          </g>
        </svg>
        <div><strong>Milano’s</strong><small>Pizzeria</small></div>
      </div>
      <button id="menu" aria-expanded="false" aria-controls="desk-nav">${icon("menu")} Menu</button>
      <nav id="desk-nav" aria-label="Main navigation">${buttons.join("")}</nav>
    </div></header>`;
}
