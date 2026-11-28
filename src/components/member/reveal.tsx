"use client";

import { useState } from "react";
import { revealAction } from "@/app/m/[token]/actions";
import type { Match } from "@/server/member";
import { ErrorBox, GiftTag, Snowflake, StitchedDivider } from "../ui";
import { useSubmit } from "../use-submit";
import { Facts } from "./facts";
import { WishCard } from "./wish-card";

/**
 * The sealed envelope, then the match. The page arrives without the match;
 * it is fetched only when the seal is pressed.
 */
export function Reveal({ token, name }: { token: string; name: string }) {
  const [match, setMatch] = useState<Match>();
  const { error, pending, run } = useSubmit();

  if (match) {
    return (
      <section data-testid="revealed" className="unseal flex flex-col gap-5" aria-live="polite">
        <h1 className="text-center font-hand text-5xl font-bold">Ho ho, {name}!</h1>
        <GiftTag label="You drew:" name={match.name} />
        <Facts budget={match.budget} exchangeDate={match.exchangeDate} />
        <StitchedDivider />
        <h2 className="font-hand text-4xl font-bold wrap-anywhere">{match.name}’s wishlist</h2>
        {match.wishlist.length === 0 ? (
          <p className="text-xl text-midnight-soft">Nothing on it yet. Check back later.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {match.wishlist.map((wish) => (
              <WishCard key={wish.id} wish={wish} />
            ))}
          </ul>
        )}
        <p className="rounded-2xl bg-sage-frost px-4 py-3 text-center text-lg font-bold">Shh… keep it a secret!</p>
      </section>
    );
  }

  function open() {
    run(async () => {
      const result = await revealAction(token);
      if (result.match) setMatch(result.match);
      return result;
    });
  }

  return (
    <section data-testid="sealed" className="flex flex-col gap-7">
      <h1 className="text-center font-hand text-5xl font-bold">The names are drawn!</h1>
      <GiftTag label="To:" name={name} />
      <div className="relative overflow-hidden rounded-2xl border border-silver bg-surface px-4 pt-28 pb-6 text-center shadow-card">
        {/* Envelope flap */}
        <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-36 w-full">
          <path d="M0 0H100L50 40Z" className="fill-sage-mid" />
          <path d="M0 0 50 40 100 0" fill="none" className="stroke-sage-deep" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
        <button
          type="button"
          onClick={open}
          disabled={pending}
          aria-label="Break the seal to see who you drew"
          className="wax relative mx-auto flex size-32 items-center justify-center text-on-dark transition-transform hover:scale-105 active:scale-95"
        >
          <span aria-hidden className="flex size-24 items-center justify-center rounded-full border-2 border-on-dark/50">
            <Snowflake className="size-16" />
          </span>
        </button>
        <p className="mt-4 font-hand text-4xl font-bold">{pending ? "Opening…" : "Tap the seal"}</p>
        <p className="text-lg text-midnight-soft">Make sure nobody is peeking.</p>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
    </section>
  );
}
