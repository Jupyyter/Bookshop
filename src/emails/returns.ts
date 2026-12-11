import { button, emailLayout, heading, MUTED, paragraph, SMALL_PRINT, subheading } from "@/emails/layout";
import { when } from "@/lib/dates";
import type { Email } from "@/lib/email";
import { escapeHtml } from "@/lib/email";
import { formatPrice } from "@/lib/pricing";
import { DELIVERY_SERVICE } from "@/lib/site";

type ReturnForEmail = {
  id: string;
  orderId: string;
  returnCode: string;
  refundCents: number;
  includesShipping: boolean;
  droppedOffAt: Date; // when our driver collects the parcel
  timeZone?: string | null; // the buyer's, from the order
  items: { title: string; quantity: number; unitPriceCents: number }[];
};

function itemsBlock(ret: ReturnForEmail) {
  const text = ret.items.map((item) => `- ${item.title}, quantity ${item.quantity}`);
  const html = `<p style="margin:0 0 16px;line-height:1.6">${ret.items
    .map((item) => `${escapeHtml(item.title)} <span style="${MUTED}">&times; ${item.quantity}</span>`)
    .join("<br>")}</p>`;
  return { text, html };
}

function build(subject: string, title: string, lines: string[], ret: ReturnForEmail, url: string, label: string): Omit<Email, "to"> {
  const items = itemsBlock(ret);
  return {
    subject,
    text: [title, "", ...lines, "", "Books in this return:", ...items.text, "", `${label}: ${url}`, "", SMALL_PRINT].join("\n"),
    html: emailLayout({
      title: subject,
      preview: lines[0],
      body: `${heading(title)}${lines.map(paragraph).join("")}
        ${subheading("Books in this return")}${items.html}
        ${button(url, label)}`,
    }),
  };
}

export function returnStartedEmail(ret: ReturnForEmail, siteUrl: string) {
  const amount = formatPrice(ret.refundCents);
  return build(
    `Return ${ret.returnCode} started`,
    "Your return has started",
    [
      `Pack the books and write the code ${ret.returnCode} on the parcel. One of our ${DELIVERY_SERVICE} drivers collects it from your delivery address ${when(ret.droppedOffAt, "on", ret.timeZone)}, at no cost.`,
      `Once the books are back with us and checked, we refund ${amount}${ret.includesShipping ? " (including delivery)" : ""} to the card you paid with.`,
    ],
    ret,
    `${siteUrl}/orders/${ret.orderId}#return-${ret.returnCode}`,
    "Follow your return",
  );
}

export function refundSentEmail(ret: ReturnForEmail, siteUrl: string) {
  const amount = formatPrice(ret.refundCents);
  return build(
    `${amount} refunded for return ${ret.returnCode}`,
    `We've refunded ${amount}`,
    [
      `Your books arrived, so we've sent ${amount} back to the card you paid with.`,
      "Banks usually take 5 to 10 working days to show a refund on your statement.",
    ],
    ret,
    `${siteUrl}/orders/${ret.orderId}#return-${ret.returnCode}`,
    "See your order",
  );
}
