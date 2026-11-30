# Onechat — Performance & UX Engineering Techniques

A living engineering log of the patterns and optimizations used across the Onechat frontend and mobile app to keep interactions feeling instant, resilient, and native.

---

## 1. Optimistic UI Updates (with Sequence Guards & Rollback)
**Where used:** [PlanParticipationPanel.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Chat/ui/PlanParticipationPanel.tsx)

### What it is
Instead of waiting for an HTTP `PUT` round-trip (`300ms–1500ms`) before updating the UI, the client **predicts the server's next state synchronously** at `0ms`, updates the screen immediately, and reconciles with the server response in the background.

### How we implemented it safely
1. **Pure State Transition (`applyOptimisticResponse`)**:
   - Updates the current user's poll vote (`in` / `maybe` / `cant_make_it`) in `participants[]` and recomputes all summary counters (`inCount`, `maybeCount`, `cantMakeItCount`, `pendingResponseCount`) synchronously before `await`.
2. **Non-Blocking Rapid Switching (`requestSeqRef`)**:
   - Buttons are **not** disabled while a request is in flight. Every tap increments `requestSeqRef.current`.
   - When an older network request resolves late, `seq !== requestSeqRef.current` discards it so stale responses never overwrite a newer tap.
3. **Automatic Rollback (`confirmedSummaryRef`)**:
   - If the latest request fails, state rolls back to `confirmedSummaryRef.current` (the last server-confirmed snapshot) and displays an inline error.

---

## 2. Stale-While-Revalidate, Request Deduplication & Prefetching
**Where used:** [PlanParticipationPanel.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Chat/ui/PlanParticipationPanel.tsx), [OnechatChatContainer.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Chat/ui/OnechatChatContainer.tsx)

### What it is
- **`sessionStorage` + In-Memory Cache**: Cached participant summaries hydrate synchronously on mount (even after a full page refresh), rendering the poll immediately while revalidating silently in the background.
- **Parallel Prefetching (`prefetchPlanParticipants`)**: Triggered the instant `getChannelPlans` / `getDMPlans` resolves, eliminating the render-then-fetch waterfall.
- **In-Flight Deduplication (`inFlightRequests`)**: Multiple components or concurrent mounts share a single network promise per `planId`.
- **Silent WebSocket Refresh**: Background refreshes never set `loading = true` when data is already visible, eliminating `"Loading participants…"` flashes.

---

## 3. Non-Blocking App Shell & Progressive Loading
**Where used:** [ConnectLayout.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Connect/Components/ConnectLayout.tsx), [ConversationList.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Connect/Components/ConversationList.tsx)

### What it is
After authentication succeeds, the workspace shell (icon rail, sidebar, and chat canvas) mounts **immediately** instead of blocking behind a second full-screen `"Loading conversations…"` overlay.
- `ConversationList` renders lightweight inline loading indicators while channels and friends fetch in parallel via React Query.

---

## 4. Parallel Fan-Out Mutations (`Promise.allSettled`)
**Where used:** [ConnectLayout.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Connect/Components/ConnectLayout.tsx) (`handleCreateChannel`), [CreateChannelModal.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Connect/Components/CreateChannelModal.tsx)

### What it is
When creating a channel and inviting multiple users:
- All `addChannelMember` calls fire concurrently via `Promise.allSettled(...)` rather than sequentially in a `for...await` loop, cutting total latency from $O(N)$ round-trips down to $1$ round-trip while isolating partial failures.

---

## 5. Physics-Safe Scroll Wheel & Snap Control
**Where used:** [PlanTimePicker.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Chat/ui/PlanTimePicker.tsx)

### What it is
- **Delta Accumulation**: Discrete mouse-wheel notches step `±1` item per notch; trackpad micro-deltas accumulate up to a `28px` threshold before stepping `±1`, preventing missed or jumped numbers.
- **Snap-Animation Coordination**: Temporarily sets `scrollSnapType = "none"` during `130–140ms` cubic ease-out `requestAnimationFrame` animations so CSS `scroll-snap-type: y mandatory` does not fight programmatic `scrollTop` updates.
- **Infinite Cycle Recentering**: Shifts `scrollTop` across `9` virtual cycles when nearing edges so scrolling stays seamless without huge DOM lists.

---

## 6. Loop-Proof Auth & Effect Stability
**Where used:** [handleResponse.ts](file:///home/adii/Projects/miloverse/frontend/src/lib/api/handleResponse.ts), [OnechatAuthExperience.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/auth/components/OnechatAuthExperience.tsx)

### What it is
- **Route-Guarded 401 Redirects**: Prevents `window.location.href` hard reloads when an unauthenticated `getMe()` check fails on public/auth routes (`/`, `/login`, `/signup`, `/auth/*`, `/home`), avoiding infinite reload loops.
- **Destructured Stable Callbacks**: Effects depend on stable function references (`setValue`) rather than newly allocated hook return objects.

---

## 7. Over-the-Air Mobile Delivery & Hoisted CI Builds
**Where used:** [capacitor.config.ts](file:///home/adii/Projects/miloverse/frontend/capacitor.config.ts), [.npmrc](file:///home/adii/Projects/miloverse/frontend/.npmrc)

### What it is
- **Hosted WebView Target (`https://milonext.vercel.app`)**: Frontend deployments go live on Android immediately without rebuilding or reinstalling the APK.
- **Hoisted `node_modules` (`node-linker=hoisted`)**: Ensures Capacitor Android plugins resolve cleanly via standard flat paths in Gradle CI builds.
