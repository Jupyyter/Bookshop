import { button, emailLayout, heading, MUTED, paragraph, RULE, SMALL_PRINT, subheading } from "@/emails/layout";
import { stripeAddressLines } from "@/lib/addresses";
import { when } from "@/lib/dates";
import type { Email } from "@/lib/email";
import { escapeHtml } from "@/lib/email";
import { type OrderDetails, orderNumber } from "@/lib/orders";
import { formatPrice, SHIPPING_LABEL } from "@/lib/pricing";

// The "order confirmed" email, built twice: as HTML and as plain text.

export function orderConfirmationEmail(order: OrderDetails, siteUrl: string): Omit<Email, "to"> {
  const number = orderNumber(order.id);
  const trackingUrl = new URL(`/orders/${order.id}`, siteUrl).toString();
  const firstName = order.shippingName?.trim().split(/\s+/)[0];
  const delivery = order.events.find((event) => event.type === "delivered");
  const method = order.shippingMethod ? SHIPPING_LABEL[order.shippingMethod] : "Delivery";

  const addressLines = [order.shippingName, ...stripeAddressLines(order.shippingAddress), order.shippingPhone ? `Phone ${order.shippingPhone}` : null].filter(
    (line): line is string => Boolean(line),
  );

  const totals: [string, string][] = [
    ["Books", formatPrice(order.subtotalCents)],
    [method, order.shippingCents === null ? "" : order.shippingCents === 0 ? "Free" : formatPrice(order.shippingCents)],
    ["Total paid", order.totalCents !== null ? formatPrice(order.totalCents) : ""],
  ];

  const subject = `Your order ${number} is confirmed`;
  const greeting = firstName ? `Hi ${firstName}, we've` : "We've";
  const intro = `${greeting} received your payment for order ${number}.${delivery ? ` It arrives ${when(delivery.happensAt, "by", order.timeZone)}.` : ""}`;
  const tracking = order.shipment ? `Delivered by ${order.shipment.carrier}, tracking number ${order.shipment.trackingNumber}.` : null;

  // ---- Plain text ----
  const text = [
    "Thank you for your order",
    "",
    intro,
    "",
    `Track your order: ${trackingUrl}`,
    "",
    "Your books",
    ...order.items.map((item) => `- ${item.title}, ${item.quantity} x ${formatPrice(item.unitPriceCents)}: ${formatPrice(item.unitPriceCents * item.quantity)}`),
    "",
    ...totals.map(([label, value]) => `${label}: ${value}`),
    "",
    "Delivered to",
    ...addressLines,
    ...(tracking ? ["", tracking] : []),
    "",
    SMALL_PRINT,
  ].join("\n");

  // ---- HTML ----
  // Every value that came from outside (book titles from the catalogue, names and addresses typed
  // at the checkout) goes through escapeHtml, so it shows as text and never runs as HTML.
  const e = escapeHtml;
  const cell = `padding:10px 0;${RULE}`;

  const itemRows = order.items
    .map(
      (item) => `
        <tr>
          <td style="${cell}"><strong>${e(item.title)}</strong><br><span style="${MUTED};font-size:14px">${item.quantity} &times; ${formatPrice(item.unitPriceCents)}</span></td>
          <td align="right" valign="top" style="${cell};white-space:nowrap;font-weight:700">${formatPrice(item.unitPriceCents * item.quantity)}</td>
        </tr>`,
    )
    .join("");

  const totalRows = totals
    .map(([label, value], index) => {
      const isLast = index === totals.length - 1;
      const style = isLast ? "padding:10px 0 0;font-weight:700;font-size:17px" : `padding:6px 0 0;${MUTED}`;
      return `
        <tr>
          <td style="${style}">${e(label)}</td>
          <td align="right" style="${style};white-space:nowrap">${value}</td>
        </tr>`;
    })
    .join("");

  const html = emailLayout({
    title: subject,
    preview: intro,
    body: `
      ${heading("Thank you for your order")}
      ${paragraph(intro)}
      ${button(trackingUrl, "Track your order")}

      ${subheading("Your books")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemRows}${totalRows}</table>

      ${subheading("Delivered to")}
      <p style="margin:0;line-height:1.55">${addressLines.map(e).join("<br>")}</p>
      ${tracking ? `<p style="margin:14px 0 0;font-size:14px;${MUTED}">${e(tracking)}</p>` : ""}`,
  });

  return { subject, html, text };
}
