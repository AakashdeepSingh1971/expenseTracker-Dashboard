// Shared by the server layout (boot script) and the client picker.

export const SCHEMES = [
  { value: "ember", label: "Ember", description: "Charcoal and grey with orange", swatch: ["#18181B", "#A1A1AA", "#F97316"] },
  { value: "graphite", label: "Graphite", description: "Black, white and greys only", swatch: ["#0E0E10", "#71717A", "#F4F4F5"] },
  { value: "lavender", label: "Lavender", description: "Ink blue with lavender", swatch: ["#141B34", "#5B6478", "#5B4BDB"] },
] as const;

export type Scheme = (typeof SCHEMES)[number]["value"];
export const DEFAULT_SCHEME: Scheme = "ember";
export const SCHEME_KEY = "ledgerly-scheme";

/** Runs inline in <head> before first paint. Keep it tiny and dependency-free. */
export const schemeBootScript = `try{var s=localStorage.getItem(${JSON.stringify(SCHEME_KEY)});if(s==="ember"||s==="graphite"||s==="lavender")document.documentElement.dataset.scheme=s}catch(e){}`;
