import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { COLORS, ImageSnowflake, SITE_NAME, TAGLINE } from "@/lib/brand";

// The link preview for every page, including private member links. It must stay generic:
// no names, group names or pairings.
export const alt = "Secret Santa";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));

const FLAKES = [
  { top: 56, left: 78, size: 92, color: COLORS.sageDeep },
  { top: 196, left: 188, size: 40, color: COLORS.snow },
  { top: 452, left: 92, size: 62, color: COLORS.silver },
  { top: 70, left: 1010, size: 56, color: COLORS.silver },
  { top: 208, left: 1086, size: 78, color: COLORS.sageDeep },
  { top: 470, left: 1030, size: 44, color: COLORS.snow },
  { top: 44, left: 300, size: 28, color: COLORS.snow },
  { top: 540, left: 262, size: 30, color: COLORS.snow },
  { top: 532, left: 890, size: 34, color: COLORS.silver },
];

export default async function Image() {
  const [caveat, nunito, courier] = await Promise.all([
    font("Caveat-Bold.ttf"),
    font("Nunito-SemiBold.ttf"),
    font("CourierPrime-Bold.ttf"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: COLORS.paper,
          color: COLORS.midnight,
        }}
      >
        {FLAKES.map((flake) => (
          <ImageSnowflake key={`${flake.top}-${flake.left}`} {...flake} />
        ))}

        <div style={{ display: "flex", fontFamily: "Caveat", fontSize: 168, lineHeight: 1 }}>{SITE_NAME}</div>
        <div style={{ display: "flex", marginTop: 12, fontFamily: "Nunito", fontSize: 40, color: COLORS.midnightSoft }}>
          {TAGLINE}
        </div>

        {/* Gift tag: pointed on the left, with a punched hole and a loop of twine. */}
        <div style={{ display: "flex", position: "relative", marginTop: 52, width: 520, height: 170, transform: "rotate(-3deg)" }}>
          {/* The viewBox starts left of and above the tag to leave room for the twine. */}
          <svg width="580" height="190" viewBox="-60 -20 580 190" style={{ position: "absolute", top: -20, left: -60 }}>
            <path d="M80 0H520V170H80L0 85Z" fill={COLORS.sageFrost} />
            <path d="M132 24V146" stroke={COLORS.sageDeep} strokeWidth="3" strokeDasharray="10 8" />
            <circle cx="72" cy="85" r="15" fill={COLORS.paper} stroke={COLORS.silver} strokeWidth="8" />
            <path d="M72 85C26 80-26 50-12 24s68 8 84 61" fill="none" stroke={COLORS.midnightSoft} strokeWidth="3" strokeDasharray="9 4" />
          </svg>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", marginLeft: 166 }}>
            <div style={{ display: "flex", fontFamily: "Courier Prime", fontSize: 32, color: COLORS.sageDeep }}>To:</div>
            <div style={{ display: "flex", fontFamily: "Caveat", fontSize: 92, lineHeight: 1, color: COLORS.berry }}>You</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Caveat", data: caveat, weight: 700, style: "normal" },
        { name: "Nunito", data: nunito, weight: 600, style: "normal" },
        { name: "Courier Prime", data: courier, weight: 700, style: "normal" },
      ],
    },
  );
}
