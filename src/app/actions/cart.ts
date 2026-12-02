"use server";

import { refresh } from "next/cache";
import { getBookCards, isBookId } from "@/lib/books";
import { addItem, quantityLimit, setItemQuantity } from "@/lib/cart";

// Server Actions are public endpoints: anyone can call them with any input, so check everything.

export async function addToCart(bookId: string): Promise<{ ok: boolean; message: string }> {
  if (!isBookId(bookId)) return { ok: false, message: "That is not a book we know." };

  const book = (await getBookCards([bookId])).get(bookId);
  if (!book) return { ok: false, message: "This book is no longer in the shop." };
  const limit = quantityLimit(book);
  if (limit === 0) return { ok: false, message: "This book is out of stock." };

  const outcome = await addItem(bookId, limit);
  refresh(); // re-render the page so the header count and the cart show the new data

  if (outcome === "max-quantity") {
    return {
      ok: false,
      message: book.availability === "in_stock" && book.stock <= limit ? `Only ${limit} left, and they are already in your cart.` : `You can buy at most ${limit} copies of one book.`,
    };
  }
  if (outcome === "cart-full") return { ok: false, message: "Your cart is full. Remove a book to add another." };
  return { ok: true, message: "Added to your cart." };
}

// Used by the cart page's forms. The clicked button sends its own name and value,
// so "−", "+" and "Remove" all share this one action.
export async function updateQuantity(formData: FormData) {
  const bookId = formData.get("bookId");
  const quantity = Number(formData.get("quantity"));
  if (!isBookId(bookId) || !Number.isInteger(quantity)) return;

  const book = (await getBookCards([bookId])).get(bookId);
  // A book that sold out in the meantime can still be removed (quantity 0), just not increased.
  await setItemQuantity(bookId, book ? quantity : 0, book ? Math.max(1, quantityLimit(book)) : 1);
  refresh();
}
