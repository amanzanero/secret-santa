"use client";

import { useState } from "react";
import { deleteWishAction, saveWishAction } from "@/app/m/[token]/actions";
import type { Wish } from "@/server/member";
import { Button, ErrorBox, Field } from "../ui";
import { useSubmit } from "../use-submit";
import { WishCard } from "./wish-card";

function WishForm({ token, wish, onClose }: { token: string; wish?: Wish; onClose: () => void }) {
  const { error, pending, onSubmit } = useSubmit();
  return (
    <form
      method="post"
      aria-label={wish ? "Edit wish" : "Add a wish"}
      className="flex flex-col gap-3 rounded-2xl border-2 border-sage-deep bg-sage-frost p-4"
      onSubmit={onSubmit((data) => saveWishAction(token, wish?.id ?? null, data), onClose)}
    >
      <Field label="What would you like?" name="title" defaultValue={wish?.title} maxLength={100} required autoFocus />
      <Field label="Link" hint="(optional)" name="url" inputMode="url" defaultValue={wish?.url ?? ""} maxLength={500} />
      <Field label="Note" hint="(optional)" name="note" placeholder="Size, color…" defaultValue={wish?.note ?? ""} maxLength={300} />
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="flex-1">
          {wish ? "Save changes" : "Save wish"}
        </Button>
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function OwnWish({ token, wish }: { token: string; wish: Wish }) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const { error, pending, run } = useSubmit();
  if (mode === "edit") {
    return (
      <li>
        <WishForm token={token} wish={wish} onClose={() => setMode("view")} />
      </li>
    );
  }
  return (
    <WishCard wish={wish}>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {mode === "delete" ? (
          <>
            <span className="font-bold">Delete this?</span>
            <Button small disabled={pending} onClick={() => run(() => deleteWishAction(token, wish.id))}>
              Yes, delete
            </Button>
            <Button small variant="quiet" onClick={() => setMode("view")}>
              Keep it
            </Button>
          </>
        ) : (
          <>
            <Button small variant="quiet" onClick={() => setMode("edit")} aria-label={`Edit ${wish.title}`}>
              Edit
            </Button>
            <Button small variant="quiet" onClick={() => setMode("delete")} aria-label={`Delete ${wish.title}`}>
              Delete
            </Button>
          </>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
    </WishCard>
  );
}

export function Wishlist({ token, wishes }: { token: string; wishes: Wish[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <section data-testid="own-wishlist" className="flex flex-col gap-3">
      <div>
        <h2 className="font-hand text-4xl font-bold">Your wishlist</h2>
        <p className="text-lg text-midnight-soft">Whoever draws you will see this.</p>
      </div>
      {wishes.length === 0 && !adding && (
        <p className="rounded-2xl border-[3px] border-dashed border-silver bg-surface/70 p-5 text-center text-lg">
          Nothing here yet. Give your Santa a hint!
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {wishes.map((wish) => (
          <OwnWish key={wish.id} token={token} wish={wish} />
        ))}
      </ul>
      {adding ? (
        <WishForm token={token} onClose={() => setAdding(false)} />
      ) : (
        <Button className="text-lg" onClick={() => setAdding(true)}>
          + Add a wish
        </Button>
      )}
    </section>
  );
}
