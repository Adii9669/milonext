import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { isGroupInvitesEnabled } = require("../featureFlag.ts") as typeof import("../featureFlag");
const { isJamEnabled } = require("../../../Jam/utils/featureFlag.ts") as typeof import("../../../Jam/utils/featureFlag");

describe("Group Invites feature flag (Phase 1 safety net)", () => {
  const originalFlag = process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES;

  afterEach(() => {
    if (originalFlag === undefined) {
      delete process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES;
    } else {
      process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES = originalFlag;
    }
  });

  it("defaults to false (off by default) when env var is unset", () => {
    delete process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES;
    assert.equal(isGroupInvitesEnabled(), false);
  });

  it("stays false for non-'true' values", () => {
    process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES = "false";
    assert.equal(isGroupInvitesEnabled(), false);
    process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES = "1";
    assert.equal(isGroupInvitesEnabled(), false);
  });

  it("enables only when NEXT_PUBLIC_FEATURE_GROUP_INVITES is 'true'", () => {
    process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES = "true";
    assert.equal(isGroupInvitesEnabled(), true);
  });

  it("does not alter existing Jam feature flag behavior", () => {
    assert.equal(isJamEnabled(), process.env.NEXT_PUBLIC_FEATURE_JAM !== "false");
  });
});
