# Group Member Invites: Implementation Plan

Add two ways to grow a group: directly add a connection, or find a user by ID and invite them, who joins only after accepting. Build it in phases, behind a feature flag, without changing how existing features behave.

## Agent Rules
1. Complete Phase 0 before editing any code. All names in this plan (tables, routes, components) are placeholders. Use the project's existing ones.
2. Reuse the current stack, patterns, components and error format. Add no new library without approval.
3. Make additive changes only. Do not rename, delete or change the meaning of existing columns, routes, props or events.
4. Work one phase at a time. Run type check, lint, tests and build after each, and commit only when they pass.
5. Never weaken, skip or delete an existing test to make a build pass.
6. Take the current user from the server session, never from the request body.
7. Do not run migrations against production or push to the main branch.

## Stop and Ask the Owner If
- Groups and channels are separate things, and it is unclear which gets this feature.
- There is no connections system, or no ID a user can safely share.
- The work needs a destructive or data-rewriting migration.
- Existing behavior contradicts a rule in this plan.
- A baseline check already fails in a way that affects this work.

---

## Scope and Product Rules
Connections are added immediately; anyone found by ID must accept first. Defaults below apply unless the owner or existing code says otherwise.

| Topic | Default rule |
|---|---|
| Who can add, invite or cancel | Group owner and admins. If there are no roles, the group creator only |
| Direct add | Target must be an accepted connection of the person adding, checked on the server |
| Search by ID | Exact match on a shareable public ID. No partial search and no listing of users |
| Connection found by ID | Show Add to group instead of Send invite |
| Invite lifetime | Expires after 7 days |
| Duplicates | One pending invite per user per group |
| After a decline | The same group cannot re-invite that user for 24 hours |
| Blocked users (either direction) | Cannot add or invite. Lookup replies "not found" |
| Inviter loses permission or leaves | Their pending invites can no longer be accepted |
| Direct add while an invite is pending | Add the member and cancel the invite |
| Group size | Enforce the existing limit, if any, at add and at accept |
| Chat history for new members | Keep current behavior |
| Plans | New members can see upcoming group plans and RSVP; they start as no response |
| Direct messages | No add-member action |

Out of scope: invite links, QR codes, invites by email or phone, bulk import, removing members, and role management.

---

## Phase 0: Codebase Discovery
Confirm each item and record file paths:
- [ ] Framework, package manager, and the commands for type check, lint, test and build
- [ ] Database, ORM, migration tool, and whether data is currently mock or local state
- [ ] Authentication, and how the server identifies the current user
- [ ] Group, channel and membership models, roles, and where member count is calculated
- [ ] Connections model, its statuses, and blocking
- [ ] User identifiers: is there a unique, non-sequential public ID or username?
- [ ] API style (route handlers, server actions, tRPC or other), validation and error format
- [ ] Realtime transport, how clients subscribe to a group, and how system messages work
- [ ] Notifications, unread counts and rate limiting
- [ ] Group header, right details sidebar, Plans tab, and shared modal, avatar and toast components
- [ ] Feature flag mechanism, test setup, and baseline results of every check

---

## Data Model and Invite States
One new invites table is the main change; membership stays in the existing table. Adapt names and types to the project.

- `group_invites`: `id`, `group_id`, `inviter_id`, `invitee_id`, `status` (`pending`, `accepted`, `declined`, `cancelled`, `expired`), `created_at`, `expires_at`, `responded_at`
- Unique index on `(group_id, invitee_id)` where `status = pending` (or locked transaction)
- Indexes on `(invitee_id, status)` and `(group_id, status)`
- Only `pending` can change (`accepted`, `declined`, `cancelled`, `expired`), each final.
- Check expiry on every read and write.

---

## Server API, Permissions and Errors
- `GET /groups/:id/member-candidates?q=` (Owner, admin)
- `POST /groups/:id/members {userIds}` (Owner, admin)
- `POST /users/lookup {groupId, publicId}` (Owner, admin)
- `POST /groups/:id/invites {publicId}` (Owner, admin)
- `GET /groups/:id/invites` (Owner, admin)
- `GET /me/invites` (Signed-in user)
- `POST /invites/:id/accept` (Invitee)
- `POST /invites/:id/decline` (Invitee)
- `DELETE /invites/:id` (Owner, admin)

---

## Build Phases
0. **Discovery**: Findings report and baseline
1. **Safety net**: Tests for current behavior + feature flag (off by default)
2. **Database**: Invites table, indexes, public ID if needed
3. **Server**: Shared membership function, operations, permissions, rate limits
4. **Direct add**: Members section and Connections tab
5. **ID invites**: Your ID, lookup tab, pending list, inbox
6. **Realtime**: Events, subscriptions, badge, system message
7. **Release check**: Full regression, accessibility, mobile, security review

## Discovery and implemented contract

Channel membership is the group model. PostgreSQL and GORM use the existing `go run . migrate` entry point. Authenticated Go handlers derive user IDs from the existing cookie/Bearer session middleware. The web inbox displays the UUID from `GET /api/me` as its shareable ID. This implementation reuses that ID for exact lookup and does not return email addresses. The existing web screens fetch friends and directly add selected connections through the single-user route. The optional bulk and candidate helpers have no callers in these screens.

The Go feature flag is `FEATURE_GROUP_INVITES=true`, the existing web flag is `NEXT_PUBLIC_FEATURE_GROUP_INVITES=true`, and Android opts in with `-PonechatGroupInvites=true`. These flags default to off. The Go implementation follows the web client's `/api/channels/{id}/invites`, `/api/me/invites`, `/api/users/lookup` and `/api/invites/{id}` routes. Create, accept and decline use POST. Cancel uses DELETE. List endpoints return arrays and accept returns `{ channel }`. Existing channel WebSocket subscriptions and plan permissions use normal channel membership after acceptance.

The Go invite tests cover expiry, final states and recipient-only responses. PostgreSQL concurrency and web/Android acceptance still need runtime checks. Lookup and creation share a tested per-account rate limit. The Go hub publishes a targeted `group_invites.changed` event after committed changes. Android refreshes its inbox and pending badge from the authenticated list. The web shell also consumes the invalidation, refetches on reconnect and handles event buffer rollover. Live two-client acceptance still needs verification.
