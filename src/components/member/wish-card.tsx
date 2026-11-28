import type { ReactNode } from "react";
import type { Wish } from "@/server/member";

export function WishCard({ wish, children }: { wish: Wish; children?: ReactNode }) {
  return (
    <li className="rounded-2xl border border-silver bg-surface p-4 shadow-card">
      <p className="text-xl font-extrabold wrap-anywhere">{wish.title}</p>
      {wish.note && <p className="mt-1 text-lg text-midnight-soft wrap-anywhere">{wish.note}</p>}
      {wish.url && (
        <a href={wish.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-lg font-bold underline underline-offset-4">
          Open link <span aria-hidden>↗</span>
          <span className="block font-label text-sm font-normal text-midnight-soft">{new URL(wish.url).hostname}</span>
        </a>
      )}
      {children}
    </li>
  );
}
