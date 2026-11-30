# Place Search & Google Maps Sharing — Architecture & Flow

## 1. Requirements Checklist

1. **Free Place Search (No Paid Google Maps API Key)**:
   - Search places by name, landmark, or address using a free, CORS-enabled geocoding API.
2. **Google Maps Link Generation**:
   - Selecting a searched place generates a valid Google Maps URL using its exact coordinates (`lat,lon`), or an encoded query fallback for custom text.
   - Clicking the shared link opens Google Maps in the browser (desktop) or launches the native Google Maps app (mobile).
3. **High-Contrast Dark UI**:
   - Fix the washed-out grey `DialogOverlay` (`bg-foreground/40`) and invisible black text in `PlaceMessageDialog`.
   - Match Onechat's dark surface system (`#16161C`, `#1A1A22`, `#2C2C38`, `#F4F4F5`, Iris Purple `#6E53CC` / `#A78BFA`).
4. **Preview Before Sending**:
   - Show the selected place's name, formatted address, coordinates, and a `"Preview in Google Maps"` link before sending into chat.

---

## 2. End-to-End Architecture Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Dialog as PlaceMessageDialog
    participant Photon as Photon API (OpenStreetMap)
    participant Chat as OnechatChatContainer
    participant WS as WebSocket / Chat History
    participant Maps as Google Maps (Web / App)

    User->>Dialog: Opens "Share Place Coordinates" & types query
    Note over Dialog: 300ms debounce + AbortController cancels stale fetches
    Dialog->>Photon: GET https://photon.komoot.io/api/?q=<query>&limit=6
    Photon-->>Dialog: GeoJSON features (name, address parts, [lon, lat])
    User->>Dialog: Selects a place from results
    Dialog->>Dialog: Build Google Maps URL:<br/>https://www.google.com/maps/search/?api=1&query=lat,lon
    Dialog-->>User: Render Selected Place Preview Card + Preview link
    User->>Dialog: Clicks "Share place"
    Dialog->>Chat: onSubmit("📍 Name — Address\nhttps://www.google.com/maps/...")
    Chat->>WS: sendMessage({ content })
    WS-->>User: Message renders with clickable Google Maps link
    User->>Maps: Clicks link -> opens exact pin on Google Maps
```

---

## 3. How the Pieces Connect

| Layer | File | Responsibility |
|---|---|---|
| **Modal Backdrop** | [dialog.tsx](file:///home/adii/Projects/miloverse/frontend/src/shared/components/ui/dialog.tsx) | Uses `bg-black/55 backdrop-blur-[2px]` instead of `bg-foreground/40` so dark modals stand out cleanly. |
| **Place Search & Preview** | [PlaceMessageDialog.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Chat/ui/PlaceMessageDialog.tsx) | Debounced Photon search, `AbortController` race protection, place selection preview card, and Google Maps link builder. |
| **Chat Dispatch** | [OnechatChatContainer.tsx](file:///home/adii/Projects/miloverse/frontend/src/features/Chat/ui/OnechatChatContainer.tsx) | `handleSharePlace` sends the formatted place + Google Maps URL over WebSocket to the active channel or DM. |

---

## 4. Why Photon + Google Maps Universal URLs?

- **Photon (`https://photon.komoot.io/api/`)**: Built on OpenStreetMap data specifically for live search-as-you-type autocomplete. Requires **zero API keys**, zero billing, and supports CORS directly from the browser.
- **Google Maps Universal Links (`https://www.google.com/maps/search/?api=1&query=...`)**: Official, free, cross-platform URL scheme supported by Google Maps on desktop browsers, Android, and iOS with no API key required.
