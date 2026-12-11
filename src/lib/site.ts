// The shop's name and the few facts about it that appear in many places (header, emails, receipt,
// browser tab). Change them here and every page follows.

// An endleaf is the blank page at the very front of a book, the one you turn before the story starts.
export const SITE_NAME = "Endleaf";
export const SITE_TAGLINE = "Books, delivered worldwide";
export const SITE_DESCRIPTION =
  "An online bookshop with more than 40,000 titles: fiction, non-fiction, children's books, manga and books in more than 25 languages, delivered to more than 200 countries.";

// The shop delivers with its own vans (no real courier company is involved or named).
export const DELIVERY_SERVICE = `${SITE_NAME} Delivery`;

// Where every parcel leaves from, as shown in the tracking history and on the receipt, and the
// country it is in: deliveries inside that country are the fastest (see lib/countries.ts and
// lib/pricing.ts).
export const WAREHOUSE_NAME = `${SITE_NAME} warehouse, Bucharest`;
export const SHOP_COUNTRY = "RO";

// Dates and times on the pages are shown in each visitor's own time zone (their browser tells the
// shop which one, see components/time-zone-cookie.tsx). Until it has, this one is used.
export const SHOP_TIME_ZONE = "Europe/Bucharest";

// Customer service, shown in the footer and on the help page. PLACEHOLDERS: the .example domain
// and the 020 7946 0xxx London numbers are reserved for examples and never reach anyone. Put the
// shop's real contact details here before the shop opens.
export const CONTACT = {
  email: "help@endleaf.example",
  phone: "+44 20 7946 0321",
  hours: "Monday to Friday, 9:00 to 18:00 (Central European Time)",
};
