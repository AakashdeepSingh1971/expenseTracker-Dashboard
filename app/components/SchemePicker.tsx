"use client";

import { Check } from "lucide-react";
import { SCHEMES } from "@/lib/schemes";
import { setScheme, useScheme } from "@/lib/client/scheme";
import { cn } from "@/lib/utils";

/** Pick the app's colour scheme. Works with light, dark and "match device". */
export function SchemePicker() {
  const scheme = useScheme();
  return (
    <div role="radiogroup" aria-label="Colour scheme" className="grid gap-2">
      {SCHEMES.map((s) => {
        const active = scheme === s.value;
        return (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setScheme(s.value)}
            className={cn(
              "transition-ui flex min-h-14 items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-left hover:bg-muted active:scale-[0.98]",
              active && "border-primary ring-1 ring-primary",
            )}
          >
            <span className="flex shrink-0 -space-x-1.5" aria-hidden>
              {s.swatch.map((c) => (
                <span key={c} className="size-5 rounded-full border-2 border-card ring-1 ring-foreground/15" style={{ background: c }} />
              ))}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{s.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{s.description}</span>
            </span>
            {active && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
