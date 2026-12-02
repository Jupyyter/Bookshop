import { escapeHtml } from "@/lib/email";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// The frame every email shares: pale background, white card with the shop's name on a petrol band,
// small print at the bottom. Email apps are far behind web browsers (no flexbox, no stylesheets in
// Gmail and Outlook), so this uses old-school tables and inline styles. That's normal for email.
//
// The colours are the site's (see globals.css), written out because emails can't use CSS variables.

const INK = "#13242c";
const INK_SOFT = "#40535b";
const BRAND = "#0b5d66";
const MARKER = "#ffe14d";
const MIST = "#f1f5f6";
const LINE = "#d7e0e3";
const SERIF = "Georgia,'Times New Roman',serif";

export const MUTED = "color:#5f7078";
export const RULE = `border-bottom:1px solid ${LINE}`;

// The line at the very bottom of every email: who sent it and why it arrived.
export const SMALL_PRINT = `${SITE_NAME}. ${SITE_TAGLINE}. You received this email because of an order or an account at ${SITE_NAME}.`;

export function emailLayout({ title, preview, body }: { title: string; preview: string; body: string }): string {
  const e = escapeHtml;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(title)}</title>
</head>
<body style="margin:0;padding:0;background:${MIST};color:${INK};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <!-- Preview text: the grey line inbox lists show next to the subject. Hidden in the email itself. -->
  <div style="display:none;max-height:0;overflow:hidden">${e(preview)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MIST}">
    <tr>
      <td align="center" style="padding:32px 16px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden">
          <tr>
            <td style="padding:18px 32px;background:${BRAND};border-bottom:4px solid ${MARKER}">
              <p style="margin:0;font-family:${SERIF};font-size:24px;font-weight:700;color:#ffffff">${e(SITE_NAME)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 32px">
              ${body}
            </td>
          </tr>
        </table>
        <p style="max-width:560px;margin:16px 0 0;font-size:12px;line-height:1.5;${MUTED}">${e(SMALL_PRINT)}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function heading(text: string): string {
  return `<h1 style="margin:24px 0 8px;font-family:${SERIF};font-size:26px;line-height:1.2;color:${INK}">${escapeHtml(text)}</h1>`;
}

export function subheading(text: string): string {
  return `<h2 style="margin:28px 0 6px;font-size:16px;color:${INK}">${escapeHtml(text)}</h2>`;
}

export function paragraph(text: string): string {
  return `<p style="margin:0 0 12px;line-height:1.55;color:${INK_SOFT}">${escapeHtml(text)}</p>`;
}

export function button(url: string, label: string): string {
  return `<p style="margin:24px 0 28px">
    <a href="${escapeHtml(url)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;padding:13px 26px;border-radius:6px;font-weight:700">${escapeHtml(label)}</a>
  </p>`;
}

// Shown under a button, for email apps that block buttons or when the link must be copied by hand.
export function linkFallback(url: string): string {
  const e = escapeHtml;
  return `<p style="margin:0;font-size:13px;line-height:1.5;${MUTED}">If the button doesn't work, copy this link into your browser:<br>
    <a href="${e(url)}" style="color:${BRAND};word-break:break-all">${e(url)}</a></p>`;
}
