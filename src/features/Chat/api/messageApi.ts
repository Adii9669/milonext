import { apiFetch }
from "@/src/lib/api/apiClient";
import type { Message } from "@/src/features/Chat/types/messages";

export type SendMessagePayload =
    | { type: "channel"; channelId: string; content: string }
    | { type: "dm"; receiverId: string; content: string };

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

export const deleteChatMessage = (messageID: string, scope: "me" | "everyone") =>
    apiFetch(`/api/messages/${messageID}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
    });
