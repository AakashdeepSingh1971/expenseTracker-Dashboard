// Categories for debits (money spent) and sources for credits (money received).
// People can add, rename, recolour and delete their own; these are the starting lists.
// Pure module: used by the store, the migration and the tests.

export type EntryKind = "debit" | "credit";

export interface CategoryDef {
  name: string;
  color: string;
}

export interface CategoryLists {
  debit: CategoryDef[];
  credit: CategoryDef[];
}

/** Default spending categories. */
export const CATEGORIES = [
  "Food",
  "Groceries",
  "Transport",
  "Rent",
  "Bills",
  "Shopping",
  "Health",
  "Entertainment",
  "Travel",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

// Chart colours, ordered so neighbours stay distinguishable in both themes.
export const CATEGORY_COLORS: Record<Category, string> = {
  Food: "#5B4BDB",
  Groceries: "#2E9E6B",
  Transport: "#C98A00",
  Rent: "#D2556E",
  Bills: "#2D8BC9",
  Shopping: "#A45BD1",
  Health: "#3FA9A0",
  Entertainment: "#E07A3F",
  Travel: "#6E7FD9",
  Other: "#8A93A6",
};

/** Default income sources. */
export const INCOME_SOURCES: CategoryDef[] = [
  { name: "Salary", color: "#2E9E6B" },
  { name: "Family", color: "#2D8BC9" },
  { name: "Freelance", color: "#A45BD1" },
  { name: "Gift", color: "#E07A3F" },
  { name: "Refund", color: "#3FA9A0" },
  { name: "Other", color: "#8A93A6" },
];

/** Colours offered for new or recoloured categories. */
export const CATEGORY_PALETTE = [
  "#5B4BDB", "#2E9E6B", "#C98A00", "#D2556E", "#2D8BC9", "#A45BD1",
  "#3FA9A0", "#E07A3F", "#6E7FD9", "#8A93A6", "#B5651D", "#C2185B",
] as const;

export const CATEGORY_NAME_MAX = 30;
export const MAX_CATEGORIES = 40;
export const FALLBACK_CATEGORY = "Other";

export function defaultCategories(): CategoryLists {
  return {
    debit: CATEGORIES.map((name) => ({ name, color: CATEGORY_COLORS[name] })),
    credit: INCOME_SOURCES.map((c) => ({ ...c })),
  };
}

/** Trims, collapses runs of whitespace and caps the length. Throws on an empty name. */
export function cleanCategoryName(name: string): string {
  const n = name.trim().replace(/\s+/g, " ").slice(0, CATEGORY_NAME_MAX);
  if (!n) throw new Error("Give it a name");
  return n;
}

/** First palette colour not in use, else cycle. */
export function nextCategoryColor(list: CategoryDef[]): string {
  const used = new Set(list.map((c) => c.color));
  return CATEGORY_PALETTE.find((c) => !used.has(c)) ?? CATEGORY_PALETTE[list.length % CATEGORY_PALETTE.length];
}

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Colour for a category name; grey if it isn't in the list. */
export function colorOf(list: CategoryDef[], name: string): string {
  return list.find((c) => c.name === name)?.color ?? CATEGORY_COLORS.Other;
}

/** Kept for older callers: true for one of the default spending categories. */
export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}
