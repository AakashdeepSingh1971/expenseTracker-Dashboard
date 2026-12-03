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

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}
