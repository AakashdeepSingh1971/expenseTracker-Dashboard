// A template (unlike a layout) remounts on every navigation, so each page eases in
// instead of appearing all at once. The shell around it stays put.
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-enter">{children}</div>;
}
