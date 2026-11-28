"use client";

import { createGroupAction, updateGroupAction } from "@/app/admin/actions";
import { Button, ErrorBox, Field } from "../ui";
import { useSubmit } from "../use-submit";

type Values = { id: string; name: string; budget: number; exchangeDate: string };

/** Creates a group, or edits `group` when given. */
export function GroupForm({ group }: { group?: Values }) {
  const { error, pending, run } = useSubmit();
  return (
    <form
      method="post"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        // No reset on success: a new group redirects, and edited values should stay.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        run(() => (group ? updateGroupAction(group.id, data) : createGroupAction(data)));
      }}
    >
      <Field label="Group name" name="name" defaultValue={group?.name} placeholder="Cousins" maxLength={60} required />
      <Field label="Budget limit" hint="(dollars)" name="budget" type="number" min={1} step={1} defaultValue={group?.budget} required />
      <Field label="Exchange date" name="exchangeDate" type="date" defaultValue={group?.exchangeDate} required />
      {error && <ErrorBox>{error}</ErrorBox>}
      <Button type="submit" variant={group ? "secondary" : "primary"} disabled={pending}>
        {group ? "Save details" : "Create group"}
      </Button>
    </form>
  );
}
