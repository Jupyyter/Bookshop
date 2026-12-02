import { button, emailLayout, heading, MUTED, paragraph, SMALL_PRINT, subheading } from "@/emails/layout";
import { when } from "@/lib/dates";
import type { Email } from "@/lib/email";
import { escapeHtml } from "@/lib/email";
import { type OrderDetails, orderNumber } from "@/lib/orders";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";
import { DELIVERY_SERVICE } from "@/lib/site";

// The "your order was delivered" email, built twice: as HTML and as plain text.

export function orderDeliveredEmail(order: OrderDetails, deliveredAt: Date, siteUrl: string): Omit<Email, "to"> {
  const number = orderNumber(order.id);
  const orderUrl = new URL(`/orders/${order.id}`, siteUrl).toString();
  const firstName = order.shippingName?.trim().split(/\s+/)[0];
  const place = [order.shippingAddress?.line1, order.shippingAddress?.city].filter(Boolean).join(", ");

  const subject = `Your order ${number} has been delivered`;
  const intro = `${firstName ? `Hi ${firstName}, your` : "Your"} books were delivered ${when(deliveredAt, "on", order.timeZone)}${place ? ` to ${place}` : ""}.`;
  const returns = `Not what you hoped for? You can return books for ${RETURN_WINDOW_DAYS} days from today. Start the return on your order's page and one of our ${DELIVERY_SERVICE} drivers collects the parcel from you, at no cost.`;

  const text = [
    "Your books have arrived",
    "",
    intro,
    "",
    "In the parcel",
    ...order.items.map((item) => `- ${item.title}, quantity ${item.quantity}`),
    "",
    returns,
    "",
    `Your order: ${orderUrl}`,
    "",
    SMALL_PRINT,
  ].join("\n");

  // Book titles come from the catalogue and the address from the checkout: escaped, so they show as text.
  const html = emailLayout({
    title: subject,
    preview: intro,
    body: `
      ${heading("Your books have arrived")}
      ${paragraph(intro)}
      ${subheading("In the parcel")}
      <p style="margin:0 0 16px;line-height:1.6">${order.items.map((item) => `${escapeHtml(item.title)} <span style="${MUTED}">&times; ${item.quantity}</span>`).join("<br>")}</p>
      ${paragraph(returns)}
      ${button(orderUrl, "See your order")}`,
  });

  return { subject, html, text };
}
