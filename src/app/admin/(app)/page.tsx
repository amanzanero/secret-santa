import Link from "next/link";
import { GroupForm } from "@/components/admin/group-form";
import { Card, DrawnStamp, Label, Snowflake, StitchedDivider } from "@/components/ui";
import { formatBudget, formatDay } from "@/lib/format";
import { listGroups } from "@/server/admin";
import { db, requireAdmin } from "@/server/context";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  await requireAdmin();
  const groups = await listGroups(db());
  return (
    <>
      <h1 className="font-hand text-6xl font-bold">Your groups</h1>
      <p className="text-midnight-soft">Each group has its own people, rules and draw.</p>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        {groups.length === 0 ? (
          <div className="rounded-3xl border-[3px] border-dashed border-silver bg-surface/70 px-6 py-14 text-center">
            <Snowflake className="mx-auto size-16 text-snow" />
            <h2 className="mt-3 font-hand text-4xl font-bold">No groups yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-midnight-soft">
              Create your first group, then add the people who are swapping gifts.
            </p>
          </div>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2">
            {groups.map((group) => (
              <li key={group.id}>
                <Link
                  href={`/admin/groups/${group.id}`}
                  className="block h-full rounded-3xl border border-silver bg-surface p-6 shadow-card hover:border-midnight"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 font-hand text-4xl/tight font-bold wrap-anywhere">{group.name}</h2>
                    {group.drawnAt && <DrawnStamp className="mt-1 text-base" />}
                  </div>
                  <Label className="mt-1">
                    {group.memberCount} {group.memberCount === 1 ? "person" : "people"}
                  </Label>
                  <StitchedDivider className="my-4" />
                  <p>
                    <strong>{formatBudget(group.budget)}</strong> budget
                  </p>
                  <p className="text-midnight-soft">{formatDay(group.exchangeDate)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Card>
          <h2 className="mb-4 font-hand text-4xl font-bold">New group</h2>
          <GroupForm />
        </Card>
      </div>
    </>
  );
}
