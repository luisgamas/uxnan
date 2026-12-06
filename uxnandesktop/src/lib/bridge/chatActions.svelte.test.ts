import { describe, expect, it } from "vitest";
import { chatActionsFor } from "./chatActions.svelte";

describe("chatActionsFor", () => {
  it("offers rename, fork, transfer, close and archive on an open chat, reopen on a closed one, restore on an archived one", () => {
    const live = ["open", "rename", "fork", "transfer", "info", "close", "archive", "delete"];
    expect(chatActionsFor({ status: "active" })).toEqual(live);
    expect(chatActionsFor({ status: "closed" })).toEqual(
      live.map((a) => (a === "close" ? "reopen" : a)),
    );
    expect(chatActionsFor({ status: "archived" })).toEqual(["open", "info", "unarchive", "delete"]);
  });
});
