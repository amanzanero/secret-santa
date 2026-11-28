import { ImageResponse } from "next/og";
import { COLORS, ImageSnowflake } from "@/lib/brand";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  // Square and full bleed: iOS rounds the corners itself.
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: COLORS.berry }}>
        <ImageSnowflake size={132} color={COLORS.onDark} />
      </div>
    ),
    size,
  );
}
