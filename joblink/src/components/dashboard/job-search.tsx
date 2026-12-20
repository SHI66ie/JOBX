"use client";

import { Cancel01Icon, Loading03Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";

/** Keyword search. A plain GET fallback, upgraded to a pending-aware navigation that keeps filters. */
export function JobSearch({ q, hidden }: { q: string; hidden: Record<string, string | string[]> }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(q);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuery(q);
  }, [q]);

  function navigate(value: string, keepScroll = false) {
    const params = new URLSearchParams(searchParams.toString());
    const next = value.trim();
    if (next) params.set("q", next);
    else params.delete("q");
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: !keepScroll });
    });
  }

  return (
    <form
      action="/dashboard"
      method="get"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        inputRef.current?.blur();
        navigate(query);
      }}
      className="relative"
    >
      {Object.entries(hidden).flatMap(([key, value]) =>
        (Array.isArray(value) ? value : [value]).map((item) => <input key={`${key}-${item}`} type="hidden" name={key} value={item} />),
      )}
      <label className="flex h-12 items-center gap-3 rounded-xl bg-neutral-100 pl-4 pr-1.5 transition-colors focus-within:bg-neutral-200/60 hover:bg-neutral-200/60">
        <Icon icon={Search01Icon} size={19} className="shrink-0 text-neutral-500" />
        <span className="sr-only">Search for jobs</span>
        <input
          ref={inputRef}
          name="q"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.preventDefault();
              setQuery("");
              if (q) navigate("", true);
            }
          }}
          placeholder="Search jobs or skills"
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-neutral-900 placeholder:text-neutral-600 focus:outline-none"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              if (q) navigate("", true);
              else inputRef.current?.focus();
            }}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-300/60 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <Icon icon={Cancel01Icon} size={16} />
          </button>
        ) : null}
        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending}
          className="inline-flex h-9 min-w-[92px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand px-4 text-[13px] font-medium text-brand-fg transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-70"
        >
          {isPending ? <Icon icon={Loading03Icon} size={15} className="animate-spin" /> : null}
          {isPending ? "Searching" : "Search"}
        </button>
      </label>
    </form>
  );
}
