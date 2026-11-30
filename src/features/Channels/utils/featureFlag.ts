/**
 * Group / Channel Member Invites feature flag.
 *
 * Ships OFF by default. Set NEXT_PUBLIC_FEATURE_GROUP_INVITES=true to enable
 * the multi-path invite modal, ID lookup, and invites inbox UI.
 */
export function isGroupInvitesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FEATURE_GROUP_INVITES === "true";
}
