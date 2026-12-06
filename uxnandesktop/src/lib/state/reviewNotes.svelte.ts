// Review notes waiting in a folder's chat composer (plan 017, phase 0).
//
// A note is written on lines of a diff — the Changes view of a file, the
// diff of what a turn changed — and waits here, keyed by the folder the diff
// was taken in, until the chat working in that folder sends it: the notes go
// in ONE message, written by the shared formatter (`formatReviewNotes`), so
// every agent reads the same text. Nothing is kept on disk: a note lives
// while the app runs, and is gone once sent or removed.
//
// FOR-DEV: notes are not persisted, re-anchored after the file changes, nor
// tracked as delivered / resolved — plan 017's later phases (anchors with
// context, outdated, a resolution report from the agent). See FOR-DEV.md →
// "Review notes: persistence and anchors".

import { SvelteMap } from "svelte/reactivity";
import type { ReviewNote } from "$shared/models/review-notes";

/** A note waiting to be sent, with the id its chip is drawn under. */
export interface PendingReviewNote extends ReviewNote {
  id: string;
}

/** Most notes one folder holds; a new one past it replaces nothing and is refused. */
export const MAX_REVIEW_NOTES = 50;

/** A folder path without a trailing separator, so `/a/b/` and `/a/b` are one key. */
function folderKey(path: string): string {
  return path.length > 1 ? path.replace(/[\\/]+$/, "") : path;
}

export class ReviewNotes {
  readonly #byFolder = new SvelteMap<string, PendingReviewNote[]>();

  /** The notes waiting for the chat working in [folder], oldest first. */
  notesFor(folder: string | undefined): PendingReviewNote[] {
    if (!folder) return [];
    return this.#byFolder.get(folderKey(folder)) ?? [];
  }

  /** Add a note for [folder]'s chat; false when the folder already holds the most it may. */
  add(folder: string, note: ReviewNote): boolean {
    const key = folderKey(folder);
    const list = this.#byFolder.get(key) ?? [];
    if (list.length >= MAX_REVIEW_NOTES) return false;
    this.#byFolder.set(key, [...list, { ...note, id: crypto.randomUUID() }]);
    return true;
  }

  remove(folder: string, id: string): void {
    const key = folderKey(folder);
    const next = (this.#byFolder.get(key) ?? []).filter((n) => n.id !== id);
    if (next.length === 0) this.#byFolder.delete(key);
    else this.#byFolder.set(key, next);
  }

  /** Take every note of [folder] (they are being sent). */
  take(folder: string): PendingReviewNote[] {
    const key = folderKey(folder);
    const notes = this.#byFolder.get(key) ?? [];
    this.#byFolder.delete(key);
    return notes;
  }
}

export const reviewNotes = new ReviewNotes();
