import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ledgerly",
    short_name: "Ledgerly",
    description: "Private expense tracker with encrypted group splitting.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#F6F7FB",
    theme_color: "#5B4BDB",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Add expense", url: "/dashboard?add=1" },
      { name: "Groups", url: "/groups" },
    ],
  };
}
