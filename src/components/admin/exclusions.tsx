"use client";

import { addExclusionAction, removeExclusionAction } from "@/app/admin/actions";
import type { GroupDetail } from "@/server/admin";
import { Button, ErrorBox, SelectField } from "../ui";
import { useSubmit } from "../use-submit";

type Props = { groupId: string; members: GroupDetail["members"]; exclusions: GroupDetail["exclusions"]; drawn: boolean };

export function Exclusions({ groupId, members, exclusions, drawn }: Props) {
  const { error, pending, run, onSubmit } = useSubmit();
  const options = members.map((m) => (
    <option key={m.id} value={m.id}>
      {m.name}
    </option>
  ));
  return (
    <>
      {exclusions.length === 0 ? (
        <p className="text-midnight-soft">No exclusions.</p>
      ) : (
        <ul>
          {exclusions.map((rule) => (
            <li
              key={`${rule.giverId}${rule.receiverId}`}
              className="flex items-center justify-between gap-3 border-t-2 border-dashed border-silver py-3 first:border-t-0"
            >
              <span className="text-lg">
                <strong>{rule.giverName}</strong> can’t draw <strong>{rule.receiverName}</strong>
              </span>
              {!drawn && (
                <Button
                  small
                  variant="quiet"
                  disabled={pending}
                  aria-label={`Delete rule: ${rule.giverName} can’t draw ${rule.receiverName}`}
                  onClick={() => run(() => removeExclusionAction(groupId, rule.giverId, rule.receiverId))}
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!drawn && members.length > 1 && (
        <form
          method="post"
          aria-label="Add an exclusion"
          className="mt-3 grid items-end gap-3 rounded-2xl bg-silver-frost p-4 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={onSubmit((data) => addExclusionAction(groupId, data))}
        >
          <SelectField label="This person" name="giverId" defaultValue="" required>
            <option value="" disabled>
              Choose…
            </option>
            {options}
          </SelectField>
          <SelectField label="can’t draw" name="receiverId" defaultValue="" required>
            <option value="" disabled>
              Choose…
            </option>
            {options}
          </SelectField>
          <Button type="submit" variant="secondary" disabled={pending}>
            Add rule
          </Button>
        </form>
      )}
      {error && (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      )}
    </>
  );
}
