import type { ReactNode } from "react";
import type { Wish } from "@/server/member";

/** A link card when the page gave us a preview, otherwise a plain link. */
function WishLink({ wish, url }: { wish: Wish; url: string }) {
  const domain = new URL(url).hostname;
  if (!wish.previewTitle && !wish.previewImage && !wish.previewSite) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-lg font-bold underline underline-offset-4">
        Open link <span aria-hidden>↗</span>
        <span className="block font-label text-sm font-normal text-midnight-soft">{domain}</span>
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="mt-3 block overflow-hidden rounded-2xl border border-silver bg-surface">
      {wish.previewImage && (
        // The image lives on the shop's own site, so next/image doesn't fit here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={wish.previewImage}
          src={wish.previewImage}
          alt=""
          loading="lazy"
          className="aspect-[1.91/1] w-full object-cover"
          // A broken image is hidden, including one that failed before React loaded.
          ref={(img) => {
            if (img?.complete && !img.naturalWidth) img.hidden = true;
          }}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
      <span className="block bg-sage-frost px-3 py-2">
        {wish.previewTitle && <span className="line-clamp-2 text-lg font-bold wrap-anywhere text-midnight">{wish.previewTitle}</span>}
        <span className="block font-label text-sm wrap-anywhere text-midnight-soft">{domain}</span>
      </span>
    </a>
  );
}

export function WishCard({ wish, children }: { wish: Wish; children?: ReactNode }) {
  return (
    <li className="rounded-2xl border border-silver bg-surface p-4 shadow-card">
      <p className="text-xl font-extrabold wrap-anywhere">{wish.title}</p>
      {wish.note && <p className="mt-1 text-lg text-midnight-soft wrap-anywhere">{wish.note}</p>}
      {wish.url && <WishLink wish={wish} url={wish.url} />}
      {children}
    </li>
  );
}
