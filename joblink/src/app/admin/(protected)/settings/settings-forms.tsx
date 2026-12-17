"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  actionChangePassword,
  actionCreateUser,
  actionSetSignupsEnabled,
} from "@/app/actions/admin";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FormState = { ok: boolean; message: string } | null;

const LABEL_CLASS = "mb-1.5 block text-sm font-medium";
const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring";

function FormNotice({ state }: { state: FormState }) {
  if (!state) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={cn(
        "rounded-lg px-3.5 py-2.5 text-sm",
        state.ok
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
          : "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
      )}
    >
      {state.message}
    </p>
  );
}

export function AddUserForm() {
  const [state, formAction, isPending] = useActionState<FormState, FormData>(
    actionCreateUser,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="new-first-name" className={LABEL_CLASS}>
            First name
          </label>
          <input
            id="new-first-name"
            name="first_name"
            type="text"
            autoComplete="off"
            maxLength={80}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="new-last-name" className={LABEL_CLASS}>
            Last name
          </label>
          <input
            id="new-last-name"
            name="last_name"
            type="text"
            autoComplete="off"
            maxLength={80}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div>
        <label htmlFor="new-email" className={LABEL_CLASS}>
          Email
        </label>
        <input
          id="new-email"
          name="email"
          type="email"
          required
          autoComplete="off"
          spellCheck={false}
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="new-password" className={LABEL_CLASS}>
            Password
          </label>
          <input
            id="new-password"
            name="password"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            className={INPUT_CLASS}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">At least 8 characters.</p>
        </div>
        <div>
          <label htmlFor="new-role" className={LABEL_CLASS}>
            Role
          </label>
          <select id="new-role" name="role" defaultValue="candidate" className={INPUT_CLASS}>
            <option value="candidate">Candidate</option>
            <option value="employer">Employer</option>
            <option value="admin">Admin</option>
          </select>
        </div>
      </div>

      <FormNotice state={state} />

      <div className="flex items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={isPending}
          className={cn(buttonVariants({ variant: "default" }), "disabled:opacity-60")}
        >
          {isPending ? "Creating…" : "Create user"}
        </button>
        <p className="text-xs text-muted-foreground">The user can sign in right away with this password.</p>
      </div>
    </form>
  );
}

export function SignupsToggleForm({ enabled }: { enabled: boolean }) {
  const [state, formAction, isPending] = useActionState<FormState, FormData>(
    actionSetSignupsEnabled,
    null,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
            enabled
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
          )}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              enabled ? "bg-emerald-500" : "bg-amber-500",
            )}
          />
          {enabled ? "Open" : "Paused"}
        </span>
        <p className="text-sm text-muted-foreground">
          {enabled
            ? "New people can create accounts on the signup page and with Google."
            : "New signups are blocked. Existing users can still sign in."}
        </p>
      </div>

      <form action={formAction} className="space-y-4">
        <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
        <FormNotice state={state} />
        <button
          type="submit"
          disabled={isPending}
          className={cn(
            buttonVariants({ variant: enabled ? "destructive" : "default" }),
            "disabled:opacity-60",
          )}
        >
          {isPending
            ? "Saving…"
            : enabled
              ? "Pause new signups"
              : "Resume new signups"}
        </button>
      </form>
    </div>
  );
}

export function ChangePasswordForm() {
  const [state, formAction, isPending] = useActionState<FormState, FormData>(
    actionChangePassword,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      <div>
        <label htmlFor="current-password" className={LABEL_CLASS}>
          Current password
        </label>
        <input
          id="current-password"
          name="current_password"
          type="password"
          required
          autoComplete="current-password"
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="new-admin-password" className={LABEL_CLASS}>
            New password
          </label>
          <input
            id="new-admin-password"
            name="new_password"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="confirm-admin-password" className={LABEL_CLASS}>
            Confirm new password
          </label>
          <input
            id="confirm-admin-password"
            name="confirm_password"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            className={INPUT_CLASS}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Use at least 8 characters. Other devices may need you to sign in again.
      </p>

      <FormNotice state={state} />

      <div className="pt-1">
        <button
          type="submit"
          disabled={isPending}
          className={cn(buttonVariants({ variant: "default" }), "disabled:opacity-60")}
        >
          {isPending ? "Updating…" : "Update password"}
        </button>
      </div>
    </form>
  );
}
