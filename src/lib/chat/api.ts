import { apiFetch } from "../api/apiClient";
import { PaginatedMessages } from "@/src/features/Chat/types/messages";

async function fetchHistory(url: string): Promise<PaginatedMessages> {
    const page: Omit<PaginatedMessages, "messages"> & { messages: PaginatedMessages["messages"] | null } =
        await apiFetch(url);
    return { ...page, messages: page.messages ?? [] };
}

export const getChannelHistory = async (
    channelId: string,
    limit = 50,
    cursor?: string
): Promise<PaginatedMessages> => {
    let url = `/api/chats/channel/${channelId}?limit=${limit}`;

    if (cursor) {
        url += `&cursor=${encodeURIComponent(cursor)}`;
    }

    return fetchHistory(url);
}

export const getDmHistory = async (
  userID: string,
  limit = 50,
  cursor?: string
): Promise<PaginatedMessages> => {
  let url = `/api/chats/dm/${userID}?limit=${limit}`;

  if (cursor) {
    url += `&cursor=${encodeURIComponent(cursor)}`;
  }

  return fetchHistory(url);
};

export const markChannelRead = (channelId: string, messageId: string) =>
    apiFetch(`/api/chats/channel/${encodeURIComponent(channelId)}/read`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId }),
    });

export const markDmRead = (userId: string, messageId: string) =>
    apiFetch(`/api/chats/dm/${encodeURIComponent(userId)}/read`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId }),
    });


