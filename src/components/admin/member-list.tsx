"use client";

import { useState } from "react";
import { addMemberAction, regenerateLinkAction, removeMemberAction, updateMemberAction } from "@/app/admin/actions";
import type { GroupDetail } from "@/server/admin";
import { Button, ErrorBox, Field, Pill, SelectField } from "../ui";
import { useSubmit } from "../use-submit";

type Member = GroupDetail["members"][number];
type Props = { groupId: string; members: (Member & { link: string })[]; drawn: boolean };

/** Anyone without a spouse, plus the current one. */
function SpouseSelect({ members, member, disabled }: { members: Member[]; member?: Member; disabled?: boolean }) {
  const choices = members.filter((m) => m.id !== member?.id && (!m.spouseId || m.spouseId === member?.id));
  return (
    <SelectField label="Spouse" hint="(optional)" name="spouseId" defaultValue={member?.spouseId ?? ""} disabled={disabled}>
      <option value="">No spouse here</option>
      {choices.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </SelectField>
  );
}

function MemberRow({ groupId, member, members, drawn }: Omit<Props, "members"> & { member: Props["members"][number]; members: Member[] }) {
  const [mode, setMode] = useState<"view" | "edit" | "remove" | "relink">("view");
  const [copy, setCopy] = useState<{ link: string; ok: boolean }>();
  const { error, setError, pending, run, onSubmit } = useSubmit();
  // A copy message only applies to the link it was made for.
  const copied = copy?.link === member.link ? copy : undefined;

  function show(next: typeof mode) {
    setError(undefined);
    setMode(next);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(member.link);
      setCopy({ link: member.link, ok: true });
    } catch {
      setCopy({ link: member.link, ok: false });
    }
  }

  return (
    <li data-member={member.name} className="border-t-2 border-dashed border-silver py-4 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-xl font-extrabold wrap-anywhere">{member.name}</p>
          {member.spouseName && <p className="text-sm text-midnight-soft">Spouse: {member.spouseName}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill done={member.opened}>{member.opened ? "Opened" : "Not opened"}</Pill>
          <Pill done={member.hasWishlist}>{member.hasWishlist ? "Wishlist filled" : "No wishlist"}</Pill>
        </div>
      </div>

      {mode === "view" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button small variant="secondary" onClick={copyLink}>
            {copied?.ok ? "Copied!" : "Copy link"}
          </Button>
          <Button small variant="quiet" onClick={() => show("relink")}>
            New link
          </Button>
          <Button small variant="quiet" onClick={() => show("edit")}>
            Edit
          </Button>
          {!drawn && (
            <Button small variant="quiet" onClick={() => show("remove")}>
              Remove
            </Button>
          )}
        </div>
      )}
      {copied && !copied.ok && (
        <p className="mt-2 text-sm">
          Copying didn’t work here. Select it by hand: <span className="font-label break-all">{member.link}</span>
        </p>
      )}

      {mode === "edit" && (
        <form
          method="post"
          className="mt-3 grid gap-3 rounded-2xl bg-silver-frost p-4 sm:grid-cols-2"
          onSubmit={onSubmit(
            (data) => {
              // A disabled select isn't sent, so keep the current spouse.
              if (drawn) data.set("spouseId", member.spouseId ?? "");
              return updateMemberAction(groupId, member.id, data);
            },
            () => setMode("view"),
          )}
        >
          <Field label="Name" name="name" defaultValue={member.name} maxLength={40} required />
          <SpouseSelect members={members} member={member} disabled={drawn} />
          <div className="flex gap-2 sm:col-span-2">
            <Button small type="submit" disabled={pending}>
              Save
            </Button>
            <Button small variant="quiet" onClick={() => show("view")}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {(mode === "remove" || mode === "relink") && (
        <div className="mt-3 rounded-2xl bg-silver-frost p-4">
          <p className="font-bold">
            {mode === "remove"
              ? `Remove ${member.name}? Their link, wishlist and exclusions go too.`
              : `Make a new link for ${member.name}? The old one stops working right away.`}
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              small
              disabled={pending}
              onClick={() =>
                run(
                  () => (mode === "remove" ? removeMemberAction : regenerateLinkAction)(groupId, member.id),
                  () => setMode("view"),
                )
              }
            >
              {mode === "remove" ? `Yes, remove ${member.name}` : "Yes, make a new link"}
            </Button>
            <Button small variant="quiet" onClick={() => show("view")}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      )}
    </li>
  );
}

function AddMember({ groupId, members }: { groupId: string; members: Member[] }) {
  const { error, pending, onSubmit } = useSubmit();
  return (
    <form
      method="post"
      aria-label="Add a person"
      className="mt-2 grid items-end gap-3 rounded-2xl bg-sage-frost p-4 sm:grid-cols-[1fr_1fr_auto]"
      onSubmit={onSubmit((data) => addMemberAction(groupId, data))}
    >
      <Field label="Name" name="name" maxLength={40} required />
      {/* Remount when the choices change so a stale pick can't linger. */}
      <SpouseSelect key={members.map((m) => `${m.id}${m.spouseId}`).join()} members={members} />
      <Button type="submit" disabled={pending}>
        Add person
      </Button>
      {error && (
        <div className="sm:col-span-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      )}
    </form>
  );
}

export function MemberList({ groupId, members, drawn }: Props) {
  return (
    <>
      {members.length === 0 ? (
        <p className="mb-3 text-midnight-soft">Nobody here yet. Add the first person below.</p>
      ) : (
        <ul className="mb-3">
          {members.map((member) => (
            <MemberRow key={member.id} groupId={groupId} member={member} members={members} drawn={drawn} />
          ))}
        </ul>
      )}
      {!drawn && <AddMember groupId={groupId} members={members} />}
    </>
  );
}
