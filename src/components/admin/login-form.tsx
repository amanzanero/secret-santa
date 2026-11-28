"use client";

import { useActionState } from "react";
import { loginAction, type Result } from "@/app/admin/actions";
import { Button, ErrorBox, Field } from "../ui";

export function LoginForm() {
  const [state, action, pending] = useActionState<Result, FormData>(loginAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Passphrase" name="passphrase" type="password" autoComplete="current-password" required />
      {state.error && <ErrorBox>{state.error}</ErrorBox>}
      <Button type="submit" disabled={pending}>
        Open the workshop
      </Button>
    </form>
  );
}
