import Link from "next/link";
import { notFound } from "next/navigation";
import { DrawPanel } from "@/components/admin/draw-panel";
import { Exclusions } from "@/components/admin/exclusions";
import { GroupForm } from "@/components/admin/group-form";
import { MemberList } from "@/components/admin/member-list";
import { Card, DrawnStamp, Label } from "@/components/ui";
import { formatBudget, formatDay } from "@/lib/format";
import { getGroupDetail } from "@/server/admin";
import { db, requireAdmin, siteUrl } from "@/server/context";

export const dynamic = "force-dynamic";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const detail = await getGroupDetail(db(), (await params).id);
  if (!detail) notFound();
  const { group, exclusions, resetLocked } = detail;
  const base = await siteUrl();
  const members = detail.members.map((m) => ({ ...m, link: `${base}/m/${m.token}` }));
  const drawn = group.drawnAt !== null;
  // A new key clears an old draw error as soon as the people or rules change.
  const rules = JSON.stringify([drawn, members.map((m) => [m.id, m.spouseId]), exclusions]);

  return (
    <>
      <Link href="/admin" className="font-bold underline underline-offset-4">
        ← All groups
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="min-w-0 font-hand text-6xl font-bold wrap-anywhere">{group.name}</h1>
        {drawn && <DrawnStamp />}
      </div>
      <Label className="mt-2">
        {formatBudget(group.budget)} budget · {formatDay(group.exchangeDate)}
      </Label>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        {/* On a phone the draw panel sits under the people and rules. */}
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <h2 className="mb-2 font-hand text-4xl font-bold">People ({members.length})</h2>
            <MemberList groupId={group.id} members={members} drawn={drawn} />
          </Card>
          <Card>
            <h2 className="font-hand text-4xl font-bold">Exclusions</h2>
            <p className="mb-3 text-midnight-soft">
              Each rule works one way only. Spouses are already skipped in both directions.
              {drawn && " Rules are fixed now that names are drawn."}
            </p>
            <Exclusions groupId={group.id} members={detail.members} exclusions={exclusions} drawn={drawn} />
          </Card>
        </div>
        <div className="flex flex-col gap-6 lg:sticky lg:top-6">
          <DrawPanel key={rules} groupId={group.id} memberCount={members.length} drawn={drawn} resetLocked={resetLocked} />
          <details className="rounded-3xl border border-silver bg-surface p-5 shadow-card">
            <summary className="font-bold">Edit group details</summary>
            <div className="mt-4">
              <GroupForm group={group} />
            </div>
          </details>
        </div>
      </div>
    </>
  );
}
