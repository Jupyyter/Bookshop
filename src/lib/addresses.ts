import { and, asc, desc, eq } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db";
import { type Address, addresses, MAX_ADDRESSES } from "@/db/schema";
import { addressFormat, addressLabelLines, findCountry } from "@/lib/countries";

// The account's address book: reading, checking what someone typed, and turning an address into
// the shape Stripe uses.

export async function listAddresses(userId: string): Promise<Address[]> {
  return db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), asc(addresses.createdAt));
}

// Always look an address up together with its owner, so an ID from the browser can't reach someone else's.
export async function findAddress(userId: string, addressId: string): Promise<Address | null> {
  if (!UUID.test(addressId)) return null;
  const [address] = await db
    .select()
    .from(addresses)
    .where(and(eq(addresses.id, addressId), eq(addresses.userId, userId)));
  return address ?? null;
}

// A saved address as the lines on a parcel label, the country last.
export function addressLines(address: Address): string[] {
  return addressLabelLines(toStripeAddress(address));
}

// The same address in the shape Stripe uses (and in which orders store it).
export function toStripeAddress(address: Pick<Address, "line1" | "line2" | "city" | "region" | "postalCode" | "country">): Stripe.Address {
  return {
    line1: address.line1,
    line2: address.line2 ?? null,
    city: address.city,
    state: address.region ?? null,
    postal_code: address.postalCode ?? null,
    country: address.country,
  };
}

// An order's address as lines of text, for pages, the receipt and emails.
export function stripeAddressLines(address: Stripe.Address | null | undefined): string[] {
  return address ? addressLabelLines(address) : [];
}

// ---------- checking the form ----------

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AddressInput = {
  label: string | null;
  fullName: string;
  phone: string | null;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  country: string;
};
export type AddressErrors = Partial<Record<keyof AddressInput, string>>;

const FIELDS = ["label", "fullName", "phone", "line1", "line2", "city", "region", "postalCode", "country"] as const;

// Everything that comes from a form is just text the browser sent, so every field is checked here
// on the server (the "required" in the HTML only helps honest visitors). What a country needs
// (a state? a postal code, and in which shape?) comes from lib/countries.ts, the same rules the
// form follows in the browser.
export function parseAddressForm(form: FormData): { data: AddressInput } | { errors: AddressErrors; values: Record<string, string> } {
  const get = (name: string) => String(form.get(name) ?? "").trim().replace(/\s+/g, " ");
  const values: Record<string, string> = Object.fromEntries(FIELDS.map((name) => [name, get(name)]));
  const errors: AddressErrors = {};

  const country = findCountry(values.country);
  const format = addressFormat(country?.code);
  if (!country) errors.country = "Choose the country.";
  if (values.label.length > 40) errors.label = "Keep the label under 40 characters.";
  if (values.fullName.length < 2 || values.fullName.length > 100) errors.fullName = "Enter the name of the person receiving the parcel.";
  const phone = values.phone.replace(/[\s().-]/g, "");
  if (phone && !/^\+?\d{7,15}$/.test(phone)) errors.phone = "Enter a phone number with its country code, like +44 20 7946 0321.";
  if (values.line1.length < 3 || values.line1.length > 200) errors.line1 = "Enter the street and number.";
  if (values.line2.length > 200) errors.line2 = "This line is too long.";
  if (values.city.length < 2 || values.city.length > 100) errors.city = "Enter the town or city.";
  // "the state", "the postal code", but "the ZIP code" and "the CEP" keep their capitals.
  const name = (label: string) => (/^[A-Z]{2,}/.test(label) ? label : label.toLowerCase());
  if (format.region?.required && values.region.length < 2) errors.region = `Enter the ${name(format.region.label)}.`;
  if (values.region.length > 100) errors.region = "This line is too long.";
  let postalCode: string | null = null;
  if (format.postal) {
    postalCode = values.postalCode.toUpperCase() || null;
    if (format.postal.required && !postalCode) errors.postalCode = `Enter the ${name(format.postal.label)}.`;
    else if (postalCode && format.postal.pattern && !format.postal.pattern.test(postalCode)) errors.postalCode = `Check the ${name(format.postal.label)}: it looks like ${format.postal.example}.`;
    else if (postalCode && !/^[A-Z0-9][A-Z0-9 -]{1,11}$/.test(postalCode)) errors.postalCode = `Check the ${name(format.postal.label)}.`;
  }

  if (Object.keys(errors).length > 0) return { errors, values };
  return {
    data: {
      label: values.label || null,
      fullName: values.fullName,
      phone: phone || null,
      line1: values.line1,
      line2: values.line2 || null,
      city: values.city,
      region: values.region || null,
      postalCode,
      country: country!.code,
    },
  };
}

// ---------- remembering the address of an order ----------

// Lowercase, without accents, spaces or punctuation: "Victory Avenue 5" → "victoryavenue5".
function simplify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Called when a signed-in customer's order is paid: if the address they typed at the checkout isn't
// in their address book yet, add it, so next time it's already there. (The first one becomes the default.)
export async function rememberAddress(tx: Tx, userId: string, name: string | null | undefined, address: Stripe.Address | null | undefined, phone?: string | null) {
  const country = findCountry(address?.country);
  if (!address?.line1 || !address.city || !country || !name) return;

  const saved = await tx
    .select({ line1: addresses.line1, city: addresses.city, postalCode: addresses.postalCode })
    .from(addresses)
    .where(eq(addresses.userId, userId));
  if (saved.length >= MAX_ADDRESSES) return;

  // Same street, town and postal code counts as already saved, however it was typed:
  // "Victory Avenue 5, Brașov" and "victory avenue 5, BRASOV" are the same place.
  const key = (line1: string, city: string, postalCode: string | null) => [line1, city, postalCode ?? ""].map(simplify).join("|");
  const newKey = key(address.line1, address.city, address.postal_code);
  if (saved.some((a) => key(a.line1, a.city, a.postalCode) === newKey)) return;

  await tx.insert(addresses).values({
    userId,
    fullName: name,
    phone: phone || null,
    line1: address.line1,
    line2: address.line2 || null,
    city: address.city,
    region: address.state || null,
    postalCode: address.postal_code || null,
    country: country.code,
    isDefault: saved.length === 0,
  });
}
