import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { Message } from "../../types/messages";

const require = createRequire(import.meta.url);
const { applyMessageRevision, compareEditTimes, deleteMessageContent } = require("../messageRevision.ts") as typeof import("../messageRevision");

test("message revisions preserve identity and ignore stale events within the same millisecond", () => {
  const first = "2026-12-01T10:00:00.123001Z";
  const second = "2026-12-01T10:00:00.123009Z";
  const message: Message = { id: "id", type: "dm", content: "before", createdAt: "2020-01-01", status: "read", replyToId: "parent" };
  const edited = applyMessageRevision(message, "id", "after", second);
  assert.equal(edited.content, "after");
  assert.equal(edited.createdAt, message.createdAt);
  assert.equal(edited.status, "read");
  assert.equal(edited.replyToId, "parent");
  assert.equal(applyMessageRevision(edited, "id", "stale", first), edited);
  assert.equal(applyMessageRevision(edited, "other", "unrelated", second), edited);
  assert.equal(compareEditTimes(second, "2026-12-01T11:00:00.123009+01:00"), 0);
});

test("deletion clears private content and wins against late edits", () => {
  const deletedAt = "2026-12-01T10:00:00Z";
  const message: Message = {
    id: "message", type: "channel", content: "private", createdAt: "2020-01-01",
    replyToId: "reply", editedAt: deletedAt, removalRequested: true,
    fileUrl: "/file", filePreviewUrl: "/preview", fileName: "voice.m4a", fileSize: 200, mimeType: "audio/mp4",
  };
  const deleted = deleteMessageContent(message, deletedAt);
  assert.equal(deleted.deletedAt, deletedAt);
  assert.equal(deleted.id, message.id);
  assert.equal(deleted.createdAt, message.createdAt);
  assert.equal(deleted.content, "");
  for (const key of ["fileUrl", "filePreviewUrl", "fileName", "fileSize", "mimeType", "replyToId", "editedAt", "removalRequested"] as const) {
    assert.equal(deleted[key], undefined);
  }
  assert.equal(applyMessageRevision(deleted, deleted.id, "late", "2026-12-01T10:01:00Z"), deleted);
});
