import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <Logo className="mb-8 justify-center" />
        <h1 className="text-xl font-semibold">This page doesn&apos;t exist</h1>
        <p className="mt-2 text-sm text-muted-foreground">Check the address, or go back to your expenses.</p>
        <Link href="/dashboard" className="mt-6 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Go to Overview
        </Link>
      </div>
    </main>
  );
}
