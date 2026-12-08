"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, Settings, Table2, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { ThemeCycleButton, ThemeToggle } from "@/components/ThemeToggle";
import { useVault } from "@/lib/client/vault";
import { useLedger } from "@/lib/client/ledger";
import { useLedgerSync } from "@/lib/client/syncLoop";
import { SyncDot } from "./SyncDot";
import { cn } from "@/lib/utils";

const NAV: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Overview", Icon: LayoutGrid },
  { href: "/expenses", label: "Expenses", Icon: Table2 },
  { href: "/groups", label: "Groups", Icon: Users },
  { href: "/settings", label: "Settings", Icon: Settings },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { me, status } = useVault();
  const { storageError } = useLedger();
  useLedgerSync();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card/50 px-4 py-5 md:flex">
        <Logo href="/?home" className="px-2" />
        <nav aria-label="Main" className="mt-8 flex flex-col gap-0.5">
          {NAV.map(({ href, label, Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-ui hover:bg-muted hover:text-foreground",
                  active && "bg-accent font-medium text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-4 px-1">
          <ThemeToggle />
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="truncate">{status === "signed-in" && me ? `Signed in as ${me.name}` : "Saved on this device"}</span>
            <SyncDot className="-my-1 shrink-0" />
          </p>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/90 px-4 backdrop-blur md:hidden">
        <Logo href="/?home" />
        <div className="flex items-center gap-1">
          <SyncDot />
          <ThemeCycleButton className="-mr-2" />
        </div>
      </header>

      <main className="min-w-0 px-4 pb-28 pt-6 sm:px-6 md:px-10 md:pb-12 md:pt-10">
        <div className="mx-auto max-w-5xl">
          {storageError && (
            <p role="alert" className="mb-6 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
              This browser is blocking on-device storage, so expenses you add now will disappear when you close the tab. Turn off
              private browsing or allow site data for this site.
            </p>
          )}
          {children}
        </div>
      </main>

      {/* Mobile tab bar */}
      <nav
        aria-label="Main"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-background/95 backdrop-blur md:hidden"
      >
        {NAV.map(({ href, label, Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "transition-ui flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground active:scale-95",
                active && "text-primary",
              )}
            >
              <Icon className={cn("transition-ui size-5", active && "-translate-y-0.5")} />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
