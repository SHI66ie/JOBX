"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { joinWaitlist } from "./actions";

type Role = "applicant" | "employer";

export default function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("applicant");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);

    startTransition(async () => {
      const result = await joinWaitlist({ email: value, role });
      if (result.error) {
        setError(result.error);
        return;
      }
      setSubmitted(true);
    });
  }

  if (submitted) {
    return (
      <div className="flex flex-col items-start">
        <div className="flex h-[52px] w-[52px] items-center justify-center rounded-[15px] bg-[#01224F] text-[22px] font-bold text-white">
          ✓
        </div>
        <h2 className="mt-6 text-[24px] font-bold text-[#01224F]" style={{ fontFamily: "var(--font-heading)" }}>
          You&apos;re on the list.
        </h2>
        <p className="mt-3 text-[14.5px] leading-relaxed text-[#111111]/70">
          Thanks — we&apos;ll email <strong className="text-[#111111]">{email.trim()}</strong> as soon as early
          access opens for {role === "employer" ? "employers" : "applicants"}.
        </p>
        <p className="mt-6 text-[13px] leading-relaxed text-[#111111]/55">
          In the meantime you can already{" "}
          {role === "employer" ? (
            <Link href="/signup?role=employer" className="font-semibold text-[#01224F] underline">
              register as an employer
            </Link>
          ) : (
            <Link href="/signup" className="font-semibold text-[#01224F] underline">
              create an applicant account
            </Link>
          )}
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2 className="text-[24px] font-bold text-[#01224F]" style={{ fontFamily: "var(--font-heading)" }}>
        Join the waitlist
      </h2>
      <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#111111]/70">
        Tell us who you are and where to reach you. It takes ten seconds.
      </p>

      <fieldset className="mt-7">
        <legend className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#111111]/55">
          I&apos;m joining as
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {(["applicant", "employer"] as const).map((option) => {
            const active = role === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setRole(option)}
                className={`rounded-xl border px-4 py-3 text-[14px] font-semibold capitalize transition ${
                  active
                    ? "border-[#01224F] bg-[#01224F] text-white"
                    : "border-[#01224F]/20 bg-white text-[#01224F] hover:border-[#01224F]/50"
                }`}
              >
                {option === "applicant" ? "An applicant" : "An employer"}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-6">
        <label htmlFor="waitlist-email" className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#111111]/55">
          Email address
        </label>
        <input
          id="waitlist-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError(null);
          }}
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "waitlist-error" : undefined}
          className="mt-3 w-full rounded-xl border border-[#01224F]/20 bg-white px-4 py-3.5 text-[15px] text-[#111111] outline-none transition placeholder:text-[#111111]/35 focus:border-[#01224F] focus:ring-2 focus:ring-[#01224F]/15"
        />
        {error && (
          <p id="waitlist-error" role="alert" className="mt-2 text-[13px] font-medium text-[#c8134d]">
            {error}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-7 flex w-full items-center justify-center rounded-xl bg-[#01224F] py-3.5 text-[14.5px] font-semibold text-white transition hover:bg-[#01224F]/90 disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Adding you to the list…" : "Join the waitlist"}
      </button>

      <p className="mt-4 text-center text-[12.5px] leading-relaxed text-[#111111]/50">
        By joining you agree to our{" "}
        <Link href="/terms" className="underline hover:text-[#01224F]">
          Terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="underline hover:text-[#01224F]">
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  );
}
