"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";

// A drop-down where every choice is an address: picking one goes there. Used for "Sort by" and
// "Per page" above a list of books, whose state lives in the address bar.
export function SelectNav({ label, value, options }: { label: string; value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();

  return (
    <span className="inline-flex items-center gap-2 text-[0.9375rem]">
      <label htmlFor={id} className="text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={pending}
        onChange={(event) => {
          const chosen = options.find((option) => option.value === event.target.value);
          if (chosen) startTransition(() => router.push(chosen.href));
        }}
        className="field min-h-9 w-auto cursor-pointer py-0 pr-8 pl-2.5 text-[0.9375rem] font-semibold"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}
