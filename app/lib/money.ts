// Amounts are stored as integer paise (₹1 = 100 paise) so sums never drift.

const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

/** ₹1,250 for whole rupees, ₹1,250.50 when there are paise. */
export function formatINR(paise: number): string {
  return (paise % 100 === 0 ? whole : exact).format(paise / 100);
}

/** Parses user input like "1,250.5" or "₹ 80" into paise. Returns null if invalid. */
export function parseRupees(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const paise = Math.round(Number(cleaned) * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

export function paiseToRupeesString(paise: number): string {
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}

/** "2026-12" style key for a date string "YYYY-MM-DD". */
export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function todayISO(): string {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function formatMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
