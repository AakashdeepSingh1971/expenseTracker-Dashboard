"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { useVault } from "@/lib/client/vault";
import { cn } from "@/lib/utils";

export default function LoginPage() {
  const vault = useVault();
  const router = useRouter();
  const id = useId();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (vault.status === "signed-in") router.replace("/settings");
  }, [vault.status, router]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const email = String(d.get("email") ?? "").trim();
    const password = String(d.get("password") ?? "");
    setError(null);
    if (mode === "signup" && password.length < 8) return setError("Use at least 8 characters for your password");
    setBusy(true);
    try {
      if (mode === "signup") await vault.signUp(String(d.get("name") ?? "").trim(), email, password);
      else await vault.signIn(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Logo className="mb-10" />
        <h1 className="text-2xl font-semibold tracking-tight">{mode === "signin" ? "Sign in" : "Create your account"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You only need an account for encrypted backups and groups. Your personal expenses work without one.
        </p>

        <div className="mt-6 inline-flex w-full rounded-lg border bg-muted/60 p-0.5" role="tablist">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn("transition-ui h-11 sm:h-9 flex-1 rounded-md text-sm text-muted-foreground", mode === m && "bg-card text-foreground shadow-sm")}
            >
              {m === "signin" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "signup" && (
            <div className="space-y-2">
              <Label htmlFor={`${id}-name`}>Name</Label>
              <Input id={`${id}-name`} name="name" autoComplete="name" required maxLength={60} />
              <p className="text-xs text-muted-foreground">Group members see this name.</p>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor={`${id}-email`}>Email</Label>
            <Input id={`${id}-email`} name="email" type="email" autoComplete="email" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-pw`}>Password</Label>
            <Input
              id={`${id}-pw`}
              name="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={mode === "signup" ? 8 : undefined}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"}
          </Button>
        </form>

        <p className="mt-8 text-center text-sm text-muted-foreground">
          <Link href="/dashboard" className="underline-offset-4 hover:text-foreground hover:underline">
            Continue without an account
          </Link>
        </p>
      </div>
    </main>
  );
}
