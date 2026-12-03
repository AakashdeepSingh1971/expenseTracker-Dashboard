"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "Match device", Icon: Monitor },
] as const;

/** Cross-fade the page between themes where the browser supports View Transitions; otherwise switch instantly. */
function switchTheme(apply: () => void) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) return apply();
  document.startViewTransition(() => flushSync(apply));
}

/** One 44px button for tight headers: cycles light → dark → match device. */
export function ThemeCycleButton({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const i = Math.max(0, OPTIONS.findIndex((o) => o.value === theme));
  const current = OPTIONS[mounted ? i : 2];
  const next = OPTIONS[(i + 1) % OPTIONS.length];
  return (
    <button
      type="button"
      aria-label={`Theme: ${current.label}. Switch to ${next.label}`}
      title={`Theme: ${current.label}`}
      onClick={() => switchTheme(() => setTheme(next.value))}
      className={cn("transition-ui grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95", className)}
    >
      <current.Icon className="size-5" />
    </button>
  );
}

/** Three-way segmented control: light, dark, or follow the device. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div role="radiogroup" aria-label="Colour theme" className={cn("inline-flex rounded-lg border bg-muted/60 p-0.5", className)}>
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => switchTheme(() => setTheme(value))}
            className={cn(
              "transition-ui grid size-11 sm:size-9 place-items-center rounded-md text-muted-foreground hover:text-foreground",
              active && "bg-card text-foreground shadow-sm",
            )}
          >
            <Icon className="size-4" />
          </button>
        );
      })}
    </div>
  );
}
