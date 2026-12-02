import Link from "next/link";
import { ChevronRightIcon } from "@/components/icons";

// "Home › Fiction › Fantasy": where this page sits in the shop, each step a link back up.
export function Breadcrumbs({ trail }: { trail: { href: string; label: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <li>
          <Link href="/" className="hover:text-ink hover:underline">
            Home
          </Link>
        </li>
        {trail.map((step) => (
          <li key={step.href} className="flex items-center gap-x-1.5">
            <ChevronRightIcon className="size-3.5" />
            <Link href={step.href} className="hover:text-ink hover:underline">
              {step.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
