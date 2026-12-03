import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-7", className)}>
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <path
        d="M20 18h24M20 26h24M33 26c0 7-6 10-13 10l16 12"
        fill="none"
        className="stroke-primary-foreground"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 rounded-md font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="text-[1.05rem]">Ledgerly</span>
    </Link>
  );
}
