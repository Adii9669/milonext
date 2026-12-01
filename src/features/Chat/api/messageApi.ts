import { apiFetch }
from "@/src/lib/api/apiClient";
import type { Message } from "@/src/features/Chat/types/messages";

export type SendMessagePayload =
    | { type: "channel"; channelId: string; content: string; replyToId?: string }
    | { type: "dm"; receiverId: string; content: string; replyToId?: string };

export const sendChatMessage = (message: SendMessagePayload): Promise<Message> =>
    apiFetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
    });

export const messagingApi = {

    getDMChat: (
        userID: string
    ) =>

        apiFetch(
            `/api/chats/dm/${userID}`
        ),
};

export const deleteChatMessage = (messageID: string, scope: "me" | "everyone", result = false): Promise<{ deletedAt?: string } | ""> =>
    apiFetch(`/api/messages/${messageID}${result ? "?result=1" : ""}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
    });

export type MessageActions = {
    reply: boolean;
    edit: boolean;
    copy: boolean;
    deleteForMe: boolean;
    deleteForEveryone: boolean;
    requestRemoval?: boolean;
};

export function getMessageActions(messageID: string, signal?: AbortSignal): Promise<MessageActions> {
    return apiFetch(`/api/messages/${encodeURIComponent(messageID)}/actions`, { signal });
}

export const requestMessageRemoval = (id: string) =>
    apiFetch(`/api/messages/${encodeURIComponent(id)}/removal-request`, { method: "POST" });

export type MessageEditVersion = { content: string; editedAt: string | null };

export function reviseChatMessage(messageID: string, content: string, expectedEditedAt?: string): Promise<MessageEditVersion> {
    return apiFetch(`/api/messages/${encodeURIComponent(messageID)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, expectedEditedAt: expectedEditedAt ?? null }),
    });
}
