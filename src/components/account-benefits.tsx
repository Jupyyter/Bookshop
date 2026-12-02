import { CheckIcon } from "@/components/icons";

// Beside the sign-in and sign-up forms: what an account is for, in a sentence each.
export function AccountBenefits() {
  const points = [
    "Follow every order on a map, from any device.",
    "Keep your addresses and cards, so the checkout takes a minute.",
    "Send books back from the order page, and see your refund arrive.",
    "Save books to your wishlist and find them again later.",
  ];
  return (
    <aside className="rounded-lg bg-brand-tint p-6 sm:p-8" aria-labelledby="why-an-account">
      <h2 id="why-an-account" className="section-title">
        With an account you can
      </h2>
      <ul className="mt-4 space-y-3 text-ink-soft">
        {points.map((point) => (
          <li key={point} className="flex gap-3">
            <CheckIcon className="mt-1 size-5 shrink-0 text-brand" />
            {point}
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm text-muted">You can also buy as a guest: an account is never required to order.</p>
    </aside>
  );
}
