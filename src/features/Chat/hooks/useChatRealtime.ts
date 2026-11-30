"use client";

import { useWebsocket } from "./useWebsocket";
import { User } from "@/src/types/user";



export function useChatRealtime(user: User | null, onChannelCreated?: (channel: { id: string; name: string; type: string; createdAt: string; creatorId: string; isPrivate?: boolean; memberCount?: number }) => void) {
  const {
    connected,
    messages,
    deletedMessageIds,
    planEvents,
    inviteEvents,
    sendMessage,
    joinChannel,
    leaveChannel,
    sendDelivered,
    sendRead,
    startTyping,
    stopTyping,
    typing,
    getTypingUsers,
  } = useWebsocket(user, onChannelCreated) as any;

  return {
    connected,
    messages,
    deletedMessageIds,
    planEvents,
    inviteEvents,
    sendMessage,
    joinChannel,
    leaveChannel,
    sendDelivered,
    sendRead,
    startTyping,
    stopTyping,
    typing,
    getTypingUsers,
  };
}
