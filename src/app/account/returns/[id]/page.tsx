import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { getReturn } from "@/lib/returns";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your return", robots: { index: false } };

type Props = PageProps<"/account/returns/[id]">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A return used to have a page of its own; it is part of its order's page now. Links to the old
// address (in emails sent before the change) land on the return, inside its order.
export default function ReturnPage({ params }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <ToTheOrder params={params} />
      </Suspense>
    </main>
  );
}

async function ToTheOrder({ params }: Pick<Props, "params">): Promise<React.ReactNode> {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requireUser(`/account/returns/${id}`);
  const ret = await getReturn(id);
  if (!ret || ret.userId !== user.id) notFound(); // someone else's return looks like no return at all
  permanentRedirect(`/orders/${ret.orderId}#return-${ret.returnCode}`);
}
