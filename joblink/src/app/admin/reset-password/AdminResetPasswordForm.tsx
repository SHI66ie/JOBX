"use client";

import { useActionState } from "react";
import { adminResetPassword } from "./actions";
import { FormMessage, PasswordField, SubmitButton } from "@/components/auth/auth-fields";

type ResetState = { error: string } | null;

export default function AdminResetPasswordForm() {
  const [state, formAction] = useActionState<ResetState, FormData>(adminResetPassword, null);

  return (
    <form action={formAction} className="auth-rise mt-9 space-y-5 [animation-delay:80ms]">
      <PasswordField
        id="password"
        name="password"
        label="New password"
        placeholder="At least 8 characters"
        autoComplete="new-password"
        minLength={8}
        maxLength={72}
        required
      />
      <PasswordField
        id="confirm_password"
        name="confirm_password"
        label="Confirm new password"
        placeholder="Type it again"
        autoComplete="new-password"
        minLength={8}
        maxLength={72}
        required
      />

      <FormMessage message={state?.error ?? null} />

      <div className="pt-2">
        <SubmitButton label="Save new password" pendingLabel="Saving…" />
      </div>
    </form>
  );
}
