"use client";

import { useState, useTransition } from "react";

export type ActionResult = { error?: string };

/**
 * Runs a server action and keeps what was typed when it fails.
 * (A plain `<form action>` clears the fields even on an error.)
 */
export function useSubmit() {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult | void>, onDone?: () => void) {
    setError(undefined);
    startTransition(async () => {
      let result: ActionResult | void;
      try {
        result = await action();
      } catch (e) {
        // Redirects travel as errors and must reach Next.
        if (e && typeof e === "object" && "digest" in e) throw e;
        setError("Something went wrong. Check your connection and try again.");
        return;
      }
      if (result?.error) setError(result.error);
      else onDone?.();
    });
  }

  function onSubmit(action: (data: FormData) => Promise<ActionResult | void>, onDone?: () => void) {
    return (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      run(
        () => action(data),
        () => {
          form.reset();
          onDone?.();
        },
      );
    };
  }

  return { error, setError, pending, run, onSubmit };
}
