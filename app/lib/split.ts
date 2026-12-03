// Group balance maths. Pure functions, no imports, so they run under `node --test`.

export interface GroupExpense {
  kind: "expense";
  paidBy: string;
  amount: number; // paise
  shares: Record<string, number>; // userId -> paise owed; must sum to amount
}

export interface GroupSettlement {
  kind: "settlement";
  from: string; // payer of the debt
  to: string;
  amount: number; // paise
}

export type GroupItem = GroupExpense | GroupSettlement;

/** Splits `amount` equally; leftover paise go to the first members so the total is exact. */
export function splitEqually(amount: number, memberIds: string[]): Record<string, number> {
  if (memberIds.length === 0) throw new Error("No members to split between");
  const base = Math.floor(amount / memberIds.length);
  let remainder = amount - base * memberIds.length;
  const shares: Record<string, number> = {};
  for (const id of memberIds) {
    shares[id] = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
  }
  return shares;
}

export function sharesTotal(shares: Record<string, number>): number {
  return Object.values(shares).reduce((a, b) => a + b, 0);
}

/**
 * Net balance per member in paise. Positive = the group owes them,
 * negative = they owe the group.
 */
export function computeBalances(items: GroupItem[]): Record<string, number> {
  const bal: Record<string, number> = {};
  const add = (id: string, v: number) => (bal[id] = (bal[id] ?? 0) + v);
  for (const it of items) {
    if (it.kind === "expense") {
      add(it.paidBy, it.amount);
      for (const [id, share] of Object.entries(it.shares)) add(id, -share);
    } else {
      add(it.from, it.amount);
      add(it.to, -it.amount);
    }
  }
  return bal;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/** Greedy minimal-ish set of payments that settles every balance to zero. */
export function suggestSettlements(balances: Record<string, number>): Transfer[] {
  const debtors = Object.entries(balances)
    .filter(([, v]) => v < 0)
    .map(([id, v]) => ({ id, v: -v }))
    .sort((a, b) => b.v - a.v);
  const creditors = Object.entries(balances)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => ({ id, v }))
    .sort((a, b) => b.v - a.v);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].v, creditors[j].v);
    if (pay > 0) out.push({ from: debtors[i].id, to: creditors[j].id, amount: pay });
    debtors[i].v -= pay;
    creditors[j].v -= pay;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return out;
}
