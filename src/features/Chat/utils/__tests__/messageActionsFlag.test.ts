import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { isMessageActionsEnabled } = require("../featureFlag.ts") as typeof import("../featureFlag");

test("message actions require an explicit opt-in", (t) => {
  const previousValue = process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS;
  t.after(() => {
    if (previousValue === undefined) delete process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS;
    else process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS = previousValue;
  });

  delete process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS;
  assert.equal(isMessageActionsEnabled(), false);
  for (const value of ["", "false", "1", "TRUE"]) {
    process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS = value;
    assert.equal(isMessageActionsEnabled(), false);
  }
  process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS = "true";
  assert.equal(isMessageActionsEnabled(), true);
});
