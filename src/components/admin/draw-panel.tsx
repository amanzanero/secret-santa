"use client";

import { useState } from "react";
import { drawAction, resetDrawAction } from "@/app/admin/actions";
import { Button, DrawnStamp, ErrorBox, StitchedDivider } from "../ui";
import { useSubmit } from "../use-submit";

type Props = { groupId: string; memberCount: number; drawn: boolean; resetLocked: boolean };

export function DrawPanel({ groupId, memberCount, drawn, resetLocked }: Props) {
  const [confirming, setConfirming] = useState(false);
  const { error, pending, run } = useSubmit();

  return (
    <section data-testid="draw-panel" className="rounded-3xl border-2 border-midnight bg-midnight p-6 text-on-dark shadow-card">
      {drawn ? (
        <>
          <div className="rounded-2xl bg-surface px-4 py-5 text-center">
            <DrawnStamp className="text-3xl" />
          </div>
          <p className="mt-4 text-lg font-bold">Names are drawn. Send everyone their private link.</p>
          <p className="mt-1 text-on-dark/80">Who drew whom stays secret, even from you.</p>
          <StitchedDivider className="my-4 border-on-dark/30" />
          {resetLocked ? (
            <>
              <p className="font-bold">
                <span aria-hidden>🔒 </span>Reset locked
              </p>
              <p className="text-on-dark/80">Someone has opened their name, so this draw is final.</p>
              <Button variant="quiet" disabled className="mt-3 w-full border-on-dark/40 text-on-dark">
                Reset draw
              </Button>
            </>
          ) : confirming ? (
            <>
              <p className="font-bold">Throw out this draw? You’ll need to draw again.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button disabled={pending} onClick={() => run(() => resetDrawAction(groupId), () => setConfirming(false))}>
                  Yes, reset
                </Button>
                <Button variant="quiet" className="text-on-dark hover:text-midnight" onClick={() => setConfirming(false)}>
                  Keep it
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-on-dark/80">Nobody has opened their name yet, so you can still start over.</p>
              <Button variant="secondary" className="mt-3 w-full" onClick={() => setConfirming(true)}>
                Reset draw
              </Button>
            </>
          )}
        </>
      ) : (
        <>
          <h2 className="font-hand text-4xl font-bold">The draw</h2>
          <p className="mt-1 text-on-dark/80">
            {memberCount < 2
              ? "Add at least two people first."
              : `${memberCount} people are in. Once drawn, people and rules are fixed.`}
          </p>
          <Button className="mt-4 w-full" disabled={pending || memberCount < 2} onClick={() => run(() => drawAction(groupId))}>
            {pending ? "Drawing…" : "Draw names"}
          </Button>
        </>
      )}
      {error && (
        <div className="mt-4 text-midnight">
          <ErrorBox title={drawn ? "Couldn’t reset" : "No draw was made"}>
            {error}
            {!drawn && <span className="mt-2 block font-normal">Nothing was saved. Change a spouse or exclusion, or add someone, then try again.</span>}
          </ErrorBox>
        </div>
      )}
    </section>
  );
}
