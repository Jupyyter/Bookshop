// The bars of an EAN-13 barcode, the kind printed on the back of every book (its number is the
// ISBN-13). Returns 95 ones and zeros, one per bar width: 1 is black. Safe to use in the browser.

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
// The first digit isn't drawn as bars: it decides which of the left six use the L or the G set.
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function ean13Bars(code: string): string | null {
  if (!/^\d{13}$/.test(code)) return null;
  const digits = [...code].map(Number);
  const parity = PARITY[digits[0]];
  const left = digits.slice(1, 7).map((digit, index) => (parity[index] === "L" ? L : G)[digit]).join("");
  const right = digits.slice(7).map((digit) => R[digit]).join("");
  return `101${left}01010${right}101`;
}

// "0-439-02348-3" or "9780439023481" → "9780439023481". An ISBN-10 gets "978" and a new check digit.
export function isbn13(isbn: string | null | undefined): string | null {
  const clean = (isbn ?? "").replace(/[^0-9Xx]/g, "").toUpperCase();
  if (/^97[89]\d{10}$/.test(clean)) return clean;
  if (!/^\d{9}[\dX]$/.test(clean)) return null;
  const body = `978${clean.slice(0, 9)}`;
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}
