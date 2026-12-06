import Link from "next/link";
import {
  ArrowLeftRight,
  BookOpen,
  CloudOff,
  Download,
  KeyRound,
  LifeBuoy,
  Smartphone,
  Tags,
  Table2,
  Target,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LedgerDemo } from "@/components/landing/LedgerDemo";
import { ReturningUserRedirect } from "@/components/landing/ReturningUserRedirect";

const FEATURES: { Icon: LucideIcon; title: string; body: string }[] = [
  {
    Icon: ArrowLeftRight,
    title: "Credit and debit, carried forward",
    body: "Log salary and money from family as credit (Cr), spending as debit (Dr). See what's left, and it carries into next month.",
  },
  {
    Icon: BookOpen,
    title: "Separate ledgers",
    body: "Keep Home and Shop apart. Each ledger has its own subtotal, and the grand total adds them up.",
  },
  {
    Icon: Tags,
    title: "Your own categories",
    body: "Add, rename or recolour spending categories and income sources. Renaming updates every entry.",
  },
  {
    Icon: Smartphone,
    title: "No account needed to start",
    body: "Everything you log is saved on your device. Open the app and add your first entry in seconds.",
  },
  {
    Icon: Table2,
    title: "Edit like a spreadsheet",
    body: "Type straight into the table. Enter saves and moves down, Tab moves across, Esc undoes.",
  },
  {
    Icon: Download,
    title: "Export to Excel or CSV",
    body: "Download any month or everything, with dates, categories and a total row ready to use.",
  },
  {
    Icon: Target,
    title: "A monthly budget",
    body: "Set a monthly limit and see the remaining amount, your daily average and the change from last month.",
  },
  {
    Icon: Users,
    title: "Split with groups",
    body: "Split equally or by exact amounts. Ledgerly works out who should pay whom with the fewest payments.",
  },
  {
    Icon: KeyRound,
    title: "End-to-end encrypted",
    body: "Backups and group entries are encrypted on your device. The server stores text it can't read.",
  },
  {
    Icon: LifeBuoy,
    title: "A recovery key if you forget",
    body: "Forget your passphrase and your recovery key gets you back in. In groups, any member can restore your access.",
  },
  {
    Icon: CloudOff,
    title: "Installs and works offline",
    body: "Add it to your home screen. Your personal ledger works with no signal at all.",
  },
];

const STEPS = [
  {
    title: "Log money in and out",
    body: "Add your salary or money from family as credit, and spending as debit. It's saved on this device straight away, even offline.",
  },
  {
    title: "Turn on encrypted backup",
    body: "Create an account and choose a passphrase. Ledgerly gives you a recovery key once. Save it. Backups are scrambled before upload.",
  },
  {
    title: "Share costs with a group",
    body: "Create a group and add friends by email. Each member gets their own locked copy of the group key, so only members can read entries.",
  },
  {
    title: "Settle up",
    body: "See who owes what, record UPI or cash payments, and remove members once their balance is zero.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-dvh">
      <ReturningUserRedirect />
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <nav aria-label="Home" className="flex items-center gap-1 sm:gap-2">
          <a href="#features" className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground sm:inline-block">
            Features
          </a>
          <a href="#how" className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground sm:inline-block">
            How it works
          </a>
          <a href="#privacy" className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground md:inline-block">
            Privacy
          </a>
          <ThemeToggle className="hidden sm:inline-flex" />
          <Button asChild size="sm" className="ml-1">
            <Link href="/expenses">Open app</Link>
          </Button>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-10 sm:px-8 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-28">
          <div>
            <h1 className="max-w-xl text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-6xl">
              Every rupee tracked. Nobody else reads it.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
              Ledgerly keeps your income and expenses on your phone and encrypts group splits before they leave it. See what came in, what went
              out and what&apos;s left, edit like a spreadsheet, and settle up with friends.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/expenses">Start tracking</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#how">See how it works</a>
              </Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Free. No account needed until you want backups or groups.</p>
          </div>
          <LedgerDemo />
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-16 border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <h2 className="max-w-lg text-3xl font-semibold tracking-tight">What you can do with it</h2>
            <ul className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ Icon, title, body }) => (
                <li key={title} className="flex gap-4">
                  <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                  <div>
                    <h3 className="font-medium">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works: a real sequence, so it's numbered */}
        <section id="how" className="scroll-mt-16 border-t">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <h2 className="max-w-lg text-3xl font-semibold tracking-tight">How it works</h2>
            <ol className="mt-12 grid gap-10 md:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="relative border-t-2 border-primary/70 pt-5">
                  <span className="num text-sm font-semibold text-primary">Step {i + 1}</span>
                  <h3 className="mt-2 font-medium">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Privacy, stated plainly */}
        <section id="privacy" className="scroll-mt-16 border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <h2 className="max-w-xl text-3xl font-semibold tracking-tight">Exactly what our server can and can&apos;t see</h2>
            <div className="mt-12 grid gap-10 md:grid-cols-2">
              <div>
                <h3 className="font-medium">Can see</h3>
                <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
                  <li>Your email address and display name</li>
                  <li>Which groups you belong to, and who else is in them</li>
                  <li>When an entry was added, and how large the encrypted data is</li>
                </ul>
              </div>
              <div>
                <h3 className="font-medium">Can&apos;t see</h3>
                <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
                  <li>Any amount, note, category or date you enter</li>
                  <li>Group names, splits or balances</li>
                  <li>Your personal income and expenses, which stay on your device unless you back them up encrypted</li>
                  <li>Your passphrase or recovery key, which never leave your device</li>
                </ul>
              </div>
            </div>
            <p className="mt-10 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              When someone is removed from a group they lose access straight away. They could still read anything they saved before leaving,
              like with any shared chat.
            </p>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-20 sm:px-8 md:flex-row md:items-center md:justify-between">
            <h2 className="max-w-md text-3xl font-semibold tracking-tight">Log your first entry in ten seconds.</h2>
            <Button asChild size="lg">
              <Link href="/expenses">Start tracking</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted-foreground sm:px-8">
          <Logo />
          <p>Your data, on your device.</p>
        </div>
      </footer>
    </div>
  );
}
