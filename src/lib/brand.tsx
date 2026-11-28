/** Shared by the page metadata and the generated preview images. Never add names or other family data here. */
export const SITE_NAME = "Secret Santa";
export const TAGLINE = "Draw names, share wishlists, keep it a secret.";

/** Tokens from planning/design.md. ImageResponse can't read the CSS variables in globals.css. */
export const COLORS = {
  paper: "#f2f7f8",
  midnight: "#14264a",
  midnightSoft: "#42537a",
  sageFrost: "#dceae2",
  sageDeep: "#466b5d",
  silver: "#b7c3cf",
  snow: "#c2d2e1",
  berry: "#c80f3f",
  onDark: "#f5fafc",
};

/** The `Snowflake` shape from components/ui, with explicit sizes and colours for ImageResponse. */
export function ImageSnowflake({ size, color, top, left }: { size: number; color: string; top?: number; left?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      style={top === undefined ? undefined : { position: "absolute", top, left }}
    >
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <path key={angle} d="M24 24V5M24 12l-5-5M24 12l5-5" transform={`rotate(${angle} 24 24)`} />
      ))}
    </svg>
  );
}
