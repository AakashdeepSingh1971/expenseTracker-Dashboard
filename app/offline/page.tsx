import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <Logo className="mb-8 justify-center" />
        <h1 className="text-xl font-semibold">You&apos;re offline</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your personal expenses still work, because they&apos;re saved on this device. Groups and backups need a connection.
        </p>
        <Link href="/dashboard" className="mt-6 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Open your expenses
        </Link>
      </div>
    </main>
  );
}
