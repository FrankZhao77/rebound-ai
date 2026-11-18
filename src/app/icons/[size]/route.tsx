import { ImageResponse } from "next/og";

const SIZES = [180, 192, 512];

// App icons drawn at request time, so there are no image files to keep in sync.
export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.includes(size)) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0f6b5c", color: "white", fontSize: size * 0.5, fontWeight: 700 }}>
        R
      </div>
    ),
    { width: size, height: size },
  );
}
