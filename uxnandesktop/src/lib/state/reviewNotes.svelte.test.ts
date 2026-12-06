import { describe, expect, it } from "vitest";
import { MAX_REVIEW_NOTES, ReviewNotes } from "./reviewNotes.svelte";

const note = (body = "x") => ({
  path: "a.ts",
  side: "new" as const,
  startLine: 1,
  endLine: 2,
  quote: "a\nb",
  body,
});

describe("ReviewNotes", () => {
  it("keeps notes per folder, a trailing separator not mattering", () => {
    const notes = new ReviewNotes();
    expect(notes.add("/w/repo/", note("one"))).toBe(true);
    notes.add("/w/repo", note("two"));
    notes.add("/w/other", note("three"));
    expect(notes.notesFor("/w/repo").map((n) => n.body)).toEqual(["one", "two"]);
    expect(notes.notesFor(undefined)).toEqual([]);
  });

  it("removes one note, and takes them all once", () => {
    const notes = new ReviewNotes();
    notes.add("/w", note("one"));
    notes.add("/w", note("two"));
    notes.remove("/w", notes.notesFor("/w")[0].id);
    expect(notes.notesFor("/w").map((n) => n.body)).toEqual(["two"]);
    expect(notes.take("/w").map((n) => n.body)).toEqual(["two"]);
    expect(notes.notesFor("/w")).toEqual([]);
  });

  it("refuses a note past the most a folder holds", () => {
    const notes = new ReviewNotes();
    for (let i = 0; i < MAX_REVIEW_NOTES; i++) expect(notes.add("/w", note())).toBe(true);
    expect(notes.add("/w", note())).toBe(false);
  });
});
