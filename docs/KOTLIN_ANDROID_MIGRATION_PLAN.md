# Onechat — Kotlin (Jetpack Compose) Native Android Migration Plan

> **Purpose:** Complete, self-contained blueprint for building the native Android Onechat app in **Kotlin + Jetpack Compose** while keeping the existing **Go backend** and **Next.js web app** intact. Designed so an AI coding agent (or developer) can execute it phase-by-phase without missing API contracts, UI tokens, or edge cases.

---

## 1. Strategic Architecture

- **Backend:** **Reuse 100%** of the existing Go REST + WebSocket backend (`/home/adii/Projects/miloverse/backend`). All clients (Next.js Web and Kotlin Android) talk to the same API and `/ws` endpoint.
- **Web App:** **Keep** `milonext` (`/home/adii/Projects/miloverse/frontend`) as the Next.js web application.
- **Native Android App:** **Create a new standalone Android project** (e.g., `/home/adii/Projects/miloverse/android-native`), separate from the Capacitor scaffold in `frontend/android/`.
  - Use `applicationId = "com.onechat.app"` so it matches the existing Onechat app identity.
  - Maintain a **single checked-in release/upload keystore** (or CI secret) and increment `versionCode` on every release so updates never fail with `"App not installed"`.

---

## 2. Recommended Kotlin Tech Stack

| Layer | Library / Choice | Why |
| :--- | :--- | :--- |
| **Language** | Kotlin 2.1+ | Null safety, Coroutines, `StateFlow`/`SharedFlow` |
| **UI** | Jetpack Compose + Material 3 | Declarative UI, 60/120fps `LazyColumn`, native animations |
| **Navigation** | Navigation Compose (Type-safe `@Serializable` routes) | Clean back-stack & deep links |
| **DI** | Hilt (`dagger.hilt.android`) | Standard Android DI for ViewModels, repos, singletons |
| **HTTP + JSON** | OkHttp 4 + Retrofit 2 + `kotlinx.serialization` | Reliable interceptors, `Authenticator` for 401 refresh, fast JSON |
| **WebSockets** | OkHttp `WebSocket` wrapped in a singleton `WebSocketManager` | Native control over reconnect backoff, ping/pong, and room joins |
| **Local Storage** | Room (message/channel/DM cache) + EncryptedSharedPreferences / DataStore | Instant offline startup + secure token storage |
| **Images** | Coil 3 (`coil-compose`) | Async image caching, thumbnails, avatars |
| **Background Audio (Jam)** | AndroidX Media3 (`media3-exoplayer`, `media3-session`, `media3-exoplayer-hls`) | Replaces Capacitor `MediaPlaybackService.java` + `hls.js`; native HLS/MP3/AAC, lock-screen controls, seek/position events |
| **Push Notifications** | Firebase Cloud Messaging (FCM) | Background message & call alerts |
| **SDK Targets** | `minSdk = 26` (or `24` if needed), `compileSdk = 36`, `targetSdk = 36` | Meets Google Play 2026 target SDK requirements |

---

## 3. Backend Prerequisites (Mobile Readiness)

Before building Android auth & realtime features, verify/add these small backend capabilities (without breaking the Next.js cookie flow):

1. **Bearer Token Auth Support (Recommended alongside HTTP-only cookies):**
   - `POST /api/auth/login` and `POST /api/auth/refresh` should return `accessToken` and `refreshToken` in the JSON body (or headers) in addition to setting cookies.
   - Auth middleware should accept `Authorization: Bearer <accessToken>` when cookies are not present.
   - Keep returning `401` with header `X-Token-Expired: true` when the access token expires so Android's OkHttp `Authenticator` can refresh cleanly.
2. **WebSocket Authentication (`/ws`):**
   - Ensure `/ws` accepts the access token via `Authorization: Bearer <token>` header (OkHttp `WebSocket` supports custom headers on handshake!) or query param if needed.
3. **FCM Device Token Endpoint (Phase 8):**
   - `POST /api/devices/push-token` (`{ token, platform: "android" }`) and `DELETE /api/devices/push-token` on logout.

---

## 4. Visual Design System & Tokens

Port the exact Onechat dark theme from `ONECHAT_CONTEXT.md` into `ui/theme/Color.kt` and `Theme.kt`:

| Token Name | Hex | Usage |
| :--- | :--- | :--- |
| `OcBgApp` | `#09090B` | Root app shell / background |
| `OcBgSidebar` | `#101012` | Navigation drawer / details sheet |
| `OcBgChatCanvas` | `#28282C` | Chat timeline canvas (or `#09090B` shell) |
| `OcBgElevated` | `#17171B` | Cards, modals, plan cards |
| `OcBgInput` | `#18181C` | Text inputs, message composer |
| `OcBgHover` | `#202026` | Pressed / selected list rows |
| `OcBorder` | `#25252B` | Primary dividers & card strokes |
| `OcBorderSubtle` | `#1C1C22` | Subtle hairline borders |
| `OcBubbleOutgoing` | `#16161B` | Sent message bubble fill (with `1.dp` border `#383844`) |
| `OcBubbleIncoming` | `#34343A` | Received message bubble fill |
| `OcTextPrimary` | `#F4F4F5` | Main text |
| `OcTextSecondary` | `#A1A1AA` | Subtitles, timestamps |
| `OcTextMuted` | `#71717A` | Placeholders, disabled labels |
| `OcAccent` | `#3B82F6` | Primary action / links |
| `OcAccentHover` | `#60A5FA` | Secondary highlight |
| `OcJamAccent` | `#6E53CC` | Onechat Jam primary Iris accent (`#A78BFA` light) |
| `OcOnline` | `#22C55E` | Online status dot |
| `OcDestructive` | `#EF4444` | Delete / error / leave actions |

**Message Bubble Geometry:**
- Outgoing: `RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp, bottomEnd = 2.dp, bottomStart = 8.dp)`, padding `horizontal = 12.dp, vertical = 8.dp`.
- Incoming: `RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp, bottomEnd = 8.dp, bottomStart = 2.dp)`, padding `horizontal = 12.dp, vertical = 8.dp`.

---

## 5. Exact Data Models (`kotlinx.serialization`)

Mirror these exact shapes from `frontend/src/types/` and `frontend/src/features/`:

```kotlin
@Serializable
data class User(
    val id: String,
    val name: String,
    val email: String,
    val status: String
)

@Serializable
data class Friend(
    val id: String,
    val name: String,
    val username: String? = null,
    val email: String? = null,
    val avatar: String? = null,
    val image: String? = null,
    val online: Boolean? = null,
    val status: String // "pending" | "accepted" | "blocked"
)

@Serializable
data class Channel(
    val id: String,
    val name: String,
    val ownerId: String,
    val createdAt: String,
    val role: String // "member" | "admin" | "owner"
)

@Serializable
data class ChannelMember(
    val userID: String,
    val username: String,
    val role: String
)

@Serializable
data class MessageSender(
    val id: String,
    val name: String
)

@Serializable
data class Message(
    val id: String,
    val type: String, // "channel" | "dm"
    val content: String,
    val createdAt: String,
    val isMine: Boolean? = null,
    val isOptimistic: Boolean? = null,
    val sender: MessageSender? = null,
    val channelId: String? = null,
    val receiverId: String? = null,
    val status: String? = null, // "sent" | "delivered" | "read"
    val fileUrl: String? = null,
    val filePreviewUrl: String? = null,
    val fileName: String? = null,
    val fileSize: Long? = null,
    val mimeType: String? = null
)

@Serializable
data class PaginatedMessages(
    val messages: List<Message>,
    val nextCursor: String? = null,
    val hasMore: Boolean
)
```

Also mirror `Plan`, `CreatePlanInput`, `UpdatePlanInput`, `PlanParticipationSummary`, `PlanParticipant`, `PlanPoll`, and `Station` (`JamProviderId`: `radio`, `audius`, `jamendo`, `spotify`, `soundcloud`, `youtube`).

---

## 6. REST API & WebSocket Contract

### REST Endpoints (Base URL from `BuildConfig.API_BASE_URL`)
- **Auth:**
  - `POST /api/auth/login`
  - `POST /api/auth/register`
  - `POST /api/auth/refresh`
  - `POST /api/auth/logout`
  - `POST /api/otp/verify` *(currently disabled in web; keep endpoint ready)*
- **Users:**
  - `GET /api/me`
  - `GET /api/users?username={query}`
- **Friends:**
  - `GET /api/friends`
  - `DELETE /api/friends/{friendId}`
  - `GET /api/friend-requests?type=incoming|outgoing`
  - `POST /api/friend-requests` (`{ userId }`)
  - `PUT /api/friend-requests/{id}/accept`
  - `PUT /api/friend-requests/{id}/reject`
- **Channels:**
  - `GET /api/channels/`
  - `POST /api/channels/` (`{ name, description? }`)
  - `DELETE /api/channels/{id}/`
  - `GET /api/channels/{id}/members`
  - `POST /api/channels/{id}/members` (`{ memberId }`)
  - `DELETE /api/channels/{id}/members`
- **Messages & Files:**
  - `GET /api/chats/channel/{channelId}?limit=50&cursor={cursor}`
  - `GET /api/chats/dm/{userId}?limit=50&cursor={cursor}`
  - `DELETE /api/messages/{messageId}?scope=me|everyone`
  - `POST /api/files/upload` (`multipart/form-data`)
- **Plans & Polls:**
  - `GET/POST /api/chats/channel/{channelId}/plans`
  - `GET/POST /api/chats/dm/{userId}/plans`
  - `GET /api/plans/me`
  - `GET/PUT /api/plans/{planId}`
  - `PUT /api/plans/{planId}/status` (`open`, `confirmed`, `completed`, `cancelled`)
  - `GET /api/plans/{planId}/participants`
  - `PUT /api/plans/{planId}/response` (`{ response: "in" | "maybe" | "cant_make_it" }`)
  - `GET/POST /api/plans/{planId}/poll`
  - `PUT /api/plans/{planId}/poll/votes`

### WebSocket Protocol (`${WS_BASE_URL}/ws`)
- **Outgoing:**
  - DM: `{"type":"dm","receiverId":"uuid","content":"..."}`
  - Channel: `{"type":"channel_message","channelId":"uuid","content":"..."}`
  - Typing: `{"type":"typing_start"|"typing_stop","channelId":"uuid"}`
  - Room sub: `{"type":"join_channel"|"leave_channel","channelId":"uuid"}`
  - Receipts: `{"type":"delivered"|"read","messageId":"uuid"}`
- **Incoming (`event` + `data`):**
  - `message` → new DM/channel message
  - `message.deleted` → `{ messageId, senderId }`
  - `ack` → `{ messageId, status: "sent"|"delivered"|"read" }`
  - `channel.created` → refresh channels list
  - `plan.created` / `plan.updated` / `plan.response_changed` / `plan.status_changed` → `{ eventId, planId, channelId }` (must deduplicate by `eventId`!)

---

## 7. Project Folder Structure (Clean Architecture + Feature Packages)

```text
app/src/main/java/com/onechat/app/
├── OnechatApplication.kt                 # @HiltAndroidApp
├── MainActivity.kt                       # Single-activity Compose host + edge-to-edge
├── core/
│   ├── config/AppConfig.kt               # API_BASE_URL, WS_BASE_URL
│   ├── network/
│   │   ├── AuthInterceptor.kt            # Attaches Bearer token
│   │   ├── TokenAuthenticator.kt         # Single-flight 401 X-Token-Expired refresh
│   │   ├── NetworkModule.kt              # OkHttp, Retrofit, Json, WebSocket
│   │   └── WebSocketManager.kt           # Reconnect backoff, room tracking, SharedFlow events
│   ├── storage/
│   │   ├── TokenStore.kt                 # EncryptedSharedPreferences / DataStore
│   │   └── OnechatDatabase.kt            # Room DB (cached messages, channels, friends)
│   └── ui/theme/
│       ├── Color.kt, Type.kt, Theme.kt   # Exact Onechat dark tokens
├── feature/
│   ├── auth/                             # LoginScreen, SignupScreen, AuthViewModel, AuthRepo
│   ├── connect/                          # HomeShell (BottomBar), ConversationListScreen, CreateChannelSheet
│   ├── chat/                             # ChatScreen, ChatViewModel, MessageBubble, ComposerBar, DetailsSheet
│   ├── plans/                            # PlanCard, CreatePlanSheet (4 steps), PlansCalendarScreen, PlanPollSheet
│   ├── friends/                          # FriendsScreen, UserSearchSheet, FriendRequestsScreen
│   └── jam/                              # JamService (Media3), JamController, JamSheet, MiniPlayer, JamChatCard
└── service/
    └── OnechatMessagingService.kt        # FCM push notifications
```

---

## 8. Phased Execution Plan (For AI Agent)

> **Rule for AI Agent:** Complete one phase at a time. After each phase, run `./gradlew testDebugUnitTest` and `./gradlew assembleDebug` and verify zero errors before moving to the next phase.

### Phase 0: Backend & Baseline Prep
- [ ] Commit any pending fixes in `frontend/` so the existing web/Capacitor repo is clean.
- [ ] Verify Go backend `/api/auth/login`, `/api/auth/refresh`, and `/ws` accept `Authorization: Bearer <token>` (and return tokens in JSON) for native mobile clients.

### Phase 1: Scaffold Android Project & Design System
- [ ] Create Android project `com.onechat.app` with Kotlin 2.1+, Compose BOM, Material 3, Hilt, Retrofit/OkHttp, `kotlinx.serialization`, Coil 3, Room, and Media3.
- [ ] Configure `local.properties` / `buildConfigField` for `API_BASE_URL` and `WS_BASE_URL`.
- [ ] Implement `Color.kt`, `Type.kt`, and `OnechatTheme` with the exact hex tokens in §4.
- [ ] Set up `MainActivity` with `enableEdgeToEdge()`, dark status/navigation bars, and `WindowCompat.setDecorFitsSystemWindows(window, false)`.

### Phase 2: Auth & Session Layer
- [ ] Implement `TokenStore` (DataStore / EncryptedSharedPreferences).
- [ ] Implement `AuthInterceptor` + `TokenAuthenticator` using a `Mutex` so concurrent `401 X-Token-Expired: true` responses trigger **only one** `/api/auth/refresh` call; clear session and navigate to Login if refresh fails.
- [ ] Build `LoginScreen`, `SignupScreen`, and `SplashGate` (calls `GET /api/me` on launch).
- [ ] **Verify:** Unit test `TokenAuthenticator` single-flight refresh; manual login/logout/auto-refresh test.

### Phase 3: Navigation Shell & Conversation List
- [ ] Build `HomeShell` with persistent Material 3 `NavigationBar` (Chats, Channels, Friends, Plans, Jam) + `MiniPlayer` docked cleanly above it.
- [ ] Build `ConversationListScreen` showing DMs and Channels with last-message preview, relative timestamp, unread dot, and "Create Channel" modal (`POST /api/channels/`).
- [ ] **Verify:** Pull-to-refresh + instant navigation between tabs.

### Phase 4: Real-Time WebSocket & Chat Timeline
- [ ] Build `WebSocketManager`:
  - Auto-connect when authenticated; exponential backoff reconnect (`1s → 2s → 4s → max 30s`).
  - Re-join active channel (`join_channel`) on reconnect.
  - Emit typed `WsEvent`s over `SharedFlow` with `eventId`/`messageId` deduplication.
- [ ] Build `ChatScreen`:
  - Reversed `LazyColumn` (`reverseLayout = true`) with **stable `key = { it.id }`** and cursor pagination (`GET /api/chats/...?limit=50&cursor=...`) triggered when scrolling near the top.
  - Optimistic message sending (`isOptimistic = true`), replaced/confirmed on `ack` / `message`.
  - Send `delivered` / `read` frames; render single/double/blue checkmarks.
  - Typing indicator (`typing_start` / `typing_stop` debounced).
  - Long-press message menu: Copy, Delete for me, Delete for everyone (`DELETE /api/messages/{id}?scope=...`).
  - Composer bar with `imePadding()`, multi-line `BasicTextField`, attachment picker (`POST /api/files/upload`), and inline image preview (`Coil` + full-screen viewer).
- [ ] **Verify:** 60/120fps scrolling on long threads, keyboard resize without jumping, real-time send/receive/delete across Web + Android.

### Phase 5: Onechat Plans & Polls
- [ ] Detect plan messages in timeline and render `PlanCard` (category badge, title, date/time, location, live RSVP counts).
- [ ] Implement RSVP mutations (`PUT /api/plans/{id}/response` with `"in" | "maybe" | "cant_make_it"`) + 60s in-memory cache.
- [ ] Build 4-step `CreatePlanSheet` (Details → Time & Place → Participants → Review) with discard confirmation.
- [ ] Build `PlansCalendarScreen` (month grid + status filter chips: `all`, `open`, `confirmed`, `completed`, `cancelled`) and Plan Details/Poll sheet.
- [ ] Handle real-time `plan.created`, `plan.updated`, `plan.response_changed`, `plan.status_changed` WebSocket events.

### Phase 6: Friends & Conversation Details
- [ ] Build `FriendsScreen` + `FriendRequestsScreen` (Incoming Accept/Reject, Outgoing Cancel, Remove Friend, User Search `GET /api/users?username=...`).
- [ ] Build `DetailsBottomSheet` (5 tabs: About, Plans, Files, Links, Media).

### Phase 7: Onechat Jam (Media3 Background Audio)
- [ ] Implement `JamPlaybackService : MediaSessionService` with `ExoPlayer` (supports MP3, AAC, and `.m3u8` HLS via `media3-exoplayer-hls`).
- [ ] Expose `JamController` singleton (play, pause, seek, queue, `playNext`, `playPrevious`, auto-advance on `STATE_ENDED`, retry backoff for live radio).
- [ ] Port `RadioBrowserApi` (mirror discovery `/json/servers` + failover + 16 fallback HTTPS stations) and `AudiusApi` (`https://api.audius.co/v1`).
- [ ] Build `MiniPlayer` (now with **working native seek bar** via ExoPlayer position updates!) and `JamSheet` (Discover / Favorites / Recents + Queue).
- [ ] Parse `[onechat:jam]` messages in `ChatScreen` into `JamChatCard` with "Tune In" button and "Share Jam" action in composer.

### Phase 8: Offline Cache, Push Notifications & Release Polish
- [ ] Cache recent conversations & last 50 messages per chat in Room for instant cold-start rendering.
- [ ] Integrate Firebase Cloud Messaging (`OnechatMessagingService`) with notification channels (`Messages`, `Plans`) and deep link to the specific DM/channel on tap.
- [ ] Configure R8/ProGuard keep rules for `kotlinx.serialization` and Retrofit models.
- [ ] Configure release signing keystore and verify `assembleRelease`.

---

## 9. Guardrails for the AI Agent

1. **Never block the main thread:** All network, Room, and file I/O must run on `Dispatchers.IO`.
2. **Always use stable keys in `LazyColumn`:** `items(messages, key = { it.id })` and `contentType` (`"text"`, `"image"`, `"plan"`, `"jam"`, `"divider"`) to maximize Compose node reuse.
3. **Deduplicate WebSocket events:** Maintain a bounded LRU set of processed `messageId` and `eventId` values so reconnects or double-emits never duplicate messages or plan cards.
4. **Edge-to-edge & Keyboard:** Always apply `imePadding()` + `navigationBarsPadding()` properly on `ChatScreen` so the composer hugs the keyboard smoothly without overlapping system bars.
5. **No silent swallows:** Surface network/WebSocket errors cleanly in UI state (snackbar/banner) while preserving optimistic message retry/delete controls.
