import { notFound } from "next/navigation";
import { Facts } from "@/components/member/facts";
import { Reveal } from "@/components/member/reveal";
import { Wishlist } from "@/components/member/wishlist";
import { GiftTag, Label, Snowflake, StitchedDivider } from "@/components/ui";
import { db } from "@/server/context";
import { getMemberView } from "@/server/member";

export const dynamic = "force-dynamic";

export default async function MemberPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await getMemberView(db(), token);
  if (!view) notFound();

  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-8 px-5 py-6">
      <div className="flex items-center justify-center gap-2 text-center">
        <Snowflake className="size-5 shrink-0 text-sage-deep" />
        <Label className="min-w-0 wrap-anywhere">Secret Santa · {view.groupName}</Label>
      </div>
      {view.drawn ? (
        <Reveal token={token} name={view.name} />
      ) : (
        <section data-testid="waiting" className="flex flex-col gap-5">
          <h1 className="text-center font-hand text-5xl font-bold">Hang tight, the names aren’t drawn yet</h1>
          <GiftTag label="To:" name={view.name} />
          <p className="text-center text-xl">Come back to this same link after the draw. While you wait, fill in your wishlist.</p>
          <Facts budget={view.budget} exchangeDate={view.exchangeDate} />
        </section>
      )}
      <StitchedDivider />
      <Wishlist token={token} wishes={view.wishlist} />
    </main>
  );
}
