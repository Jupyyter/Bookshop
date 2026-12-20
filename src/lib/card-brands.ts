// "visa" → "Visa", "amex" → "American Express": how Stripe names a card brand, the way people write it.
const BRANDS: Record<string, string> = { amex: "American Express", diners: "Diners Club", jcb: "JCB", mastercard: "Mastercard", unionpay: "UnionPay", visa: "Visa" };

export function brandName(brand: string): string {
  return BRANDS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1);
}
