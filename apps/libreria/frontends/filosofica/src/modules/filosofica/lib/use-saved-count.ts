"use client"

import { useWishlist } from "@modules/literaria/lib/wishlist-store"
import type { CardBook } from "./card"
import { savedCount, savedViewState, type SavedBook } from "./saved"

/**
 * Saved books of the signed-in reader that «Guardados» would show, optimistic
 * changes included; 0 without a session. Same inputs as SavedView.
 */
export const useSavedCount = (books: readonly SavedBook[] | null, catalog?: readonly CardBook[]) => {
  const { signedIn, state } = useWishlist()
  return savedCount(savedViewState({ signedIn, books: books ?? [], catalog, savedIds: state.saved, known: state.known }))
}
