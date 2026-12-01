import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { Message } from "../../types/messages";

const require = createRequire(import.meta.url);
const { replyPreview } = require("../replyPreview.ts") as typeof import("../replyPreview");

test("quotes label media and preserve the text of the direct parent", () => {
  const base: Message = { id: "message", type: "dm", createdAt: "2026-12-01T00:00:00Z", content: "  first\nsecond  " };
  assert.equal(replyPreview({ ...base, replyToId: "parent" }), "first\nsecond");
  assert.equal(replyPreview({ ...base, fileUrl: "/attachment", mimeType: "image/png" }), "Photo");
  assert.equal(replyPreview({ ...base, fileUrl: "/attachment", fileName: "note.m4a" }), "Voice message");
  assert.equal(replyPreview({ ...base, fileUrl: "/attachment", fileName: "report.pdf" }), "report.pdf");
});
