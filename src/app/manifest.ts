import type { MetadataRoute } from "next";

// Lets phones install the app to the home screen (KAN-42).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rebound AI",
    short_name: "Rebound",
    description: "Daily exercise support that follows your clinician's limits. Test version.",
    start_url: "/today",
    display: "standalone",
    background_color: "#f6f7f5",
    theme_color: "#0f6b5c",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
