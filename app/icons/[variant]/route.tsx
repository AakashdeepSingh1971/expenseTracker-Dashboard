import { ImageResponse } from "next/og";

// PNG app icons for the PWA manifest, drawn at build time from the same mark as /icon.svg.
const SIZES = { "192": 192, "512": 512, maskable: 512, "apple-touch-icon": 180 } as const;
type Variant = keyof typeof SIZES;

export const dynamic = "force-static";
export function generateStaticParams() {
  return Object.keys(SIZES).map((variant) => ({ variant }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  if (!(variant in SIZES)) return new Response("Not found", { status: 404 });
  const size = SIZES[variant as Variant];
  // Maskable icons need their mark inside the central 80% safe zone.
  const inset = variant === "maskable" ? 0.2 : 0.14;
  const mark = Math.round(size * (1 - inset * 2));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#5B4BDB",
        }}
      >
        <svg width={mark} height={mark} viewBox="16 14 32 38">
          <path
            d="M20 18h24M20 26h24M33 26c0 7-6 10-13 10l16 12"
            fill="none"
            stroke="#fff"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
