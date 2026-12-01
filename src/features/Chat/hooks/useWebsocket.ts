"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { Message, PaginatedMessages } from "@/src/features/Chat/types/messages";
import { User } from "@/src/types/user";
import { sendChatMessage, type SendMessagePayload } from "@/src/features/Chat/api/messageApi";
import { refreshToken } from "@/src/lib/api/refreshToken";
import { env } from "@/src/lib/env";
import { applyMessageRevision, deleteMessageContent } from "@/src/features/Chat/utils/messageRevision";
import { isMessageActionsEnabled } from "@/src/features/Chat/utils/featureFlag";

/* =========================
   Types
========================= */

export type OutgoingWSMessage =
  | { type: "typing_start"; channelId: string }
  | { type: "typing_stop"; channelId: string }
  | { type: "join_channel"; channelId: string }
  | { type: "leave_channel"; channelId: string }
  | { type: "delivered"; messageId: string }
  | { type: "read"; messageId: string };

export type WSMessageEvent = {
  event: "message";
  data: {
    id: string;
    type: "dm" | "channel";
    content: string;
    createdAt: string;
    sender: {
      id: string;
      name: string;
    };
    receiverId?: string | null;
    channelId?: string | null;
  };
};

export type WSMessageDeletedEvent = {
  event: "message.deleted";
  data: { messageId: string; senderId: string; receiverId?: string | null; channelId?: string | null };
};

export type PlanRealtimeEventName =
  | "plan.created"
  | "plan.response_changed"
  | "plan.updated"
  | "plan.confirmed"
  | "plan.cancelled"
  | "plan.status_changed"
  | "plan.poll_changed"
  | "plan.deleted";

export type PlanRealtimeEvent = {
  event: PlanRealtimeEventName;
  data: {
    eventId: string;
    planId: string;
    channelId?: string;
    dmUserLowId?: string;
    dmUserHighId?: string;
  };
};

export type WSAckEvent = {
  event: "ack";
  data: {
    messageId: string;
    status: "sent" | "delivered" | "read";
  };
};

export type WSChannelCreatedEvent = {
  event: "channel.created";
  data: {
    id: string;
    name: string;
    type: string;
    createdAt: string;
    creatorId: string;
    isPrivate?: boolean;
    memberCount?: number;
  };
};

export type GroupInviteRealtimeEvent = {
  event: "group_invites.changed" | "invite.created" | "invite.updated" | "group.member_added" | "channel.member_added";
  data: {
    inviteId?: string;
    channelId?: string;
    groupId?: string;
    userId?: string;
    status?: string;
  };
};

export type IncomingWS = WSMessageEvent | WSMessageDeletedEvent | WSAckEvent | WSChannelCreatedEvent | GroupInviteRealtimeEvent;

/* =========================
   Status Guard (FIX)
========================= */

const validStatuses = ["sent", "delivered", "read"] as const;
type MessageStatus = (typeof validStatuses)[number];

function isValidStatus(s: any): s is MessageStatus {
  return validStatuses.includes(s);
}

/* =========================
   Hook
========================= */

export function useWebsocket(user: User | null, onChannelCreated?: (channel: WSChannelCreatedEvent["data"]) => void) {
  const queryClient = useQueryClient();
  const wsRef = useRef<WebSocket | null>(null);
  const outgoingQueue = useRef<OutgoingWSMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [deletedMessageIds, setDeletedMessageIds] = useState<string[]>([]);
  const [planEvents, setPlanEvents] = useState<PlanRealtimeEvent[]>([]);
  const [inviteEvents, setInviteEvents] = useState<GroupInviteRealtimeEvent[]>([]);
  const [typing, setTyping] = useState<Record<string, string[]>>({});

  const reconnectRef = useRef<number | null>(null);
  const userId = user?.id;
  const activeUserId = useRef(userId);
  useEffect(() => {
    activeUserId.current = userId;
  }, [userId]);

  const typingTimeouts = useRef<Record<string, Record<string, number>>>({});
  const seenPlanEventIDs = useRef<Set<string>>(new Set());

  /* =========================
     Connect
  ========================== */

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let reconnectDelay = 1_000;

    const connect = () => {
      if (
        wsRef.current?.readyState === WebSocket.OPEN ||
        wsRef.current?.readyState === WebSocket.CONNECTING
      ) {
        return;
      }

      const socketUrl = new URL("/api/ws", env.NEXT_PUBLIC_API_URL);
      socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(socketUrl);
      let opened = false;
      wsRef.current = ws;

      ws.onopen = () => {
        opened = true;
        setConnected(true);
        if (isMessageActionsEnabled()) void queryClient.invalidateQueries({ queryKey: ["chat-history", userId] });
        reconnectDelay = 1_000;

        while (
          outgoingQueue.current.length > 0 &&
          wsRef.current?.readyState === WebSocket.OPEN
        ) {
          const next = outgoingQueue.current.shift();
          if (next) wsRef.current.send(JSON.stringify(next));
        }
      };

      ws.onmessage = (e: MessageEvent<string>) => {
        try {
          const raw = JSON.parse(e.data);

          if (typeof raw.event === "string" && raw.event.startsWith("plan.") && raw.data?.eventId && raw.data?.planId) {
            const event = raw as PlanRealtimeEvent;
            if (!seenPlanEventIDs.current.has(event.data.eventId)) {
              seenPlanEventIDs.current.add(event.data.eventId);
              if (seenPlanEventIDs.current.size > 500) {
                const oldest = seenPlanEventIDs.current.values().next().value;
                if (oldest) seenPlanEventIDs.current.delete(oldest);
              }
              setPlanEvents((previous) => [...previous, event].slice(-200));
            }
            return;
          }

          function patchMessages(update: (message: Message) => Message) {
            setMessages((previous) => previous.map(update));
            queryClient.setQueriesData<InfiniteData<PaginatedMessages>>(
              { queryKey: ["chat-history", userId] },
              (current) => current && {
                ...current,
                pages: current.pages.map((page) => ({ ...page, messages: page.messages.map(update) })),
              },
            );
          }

          if (raw.event === "message.deleted" && raw.data?.messageId) {
            const deletedId = String(raw.data.messageId);
            if (raw.data.hiddenFor && raw.data.hiddenFor !== userId) return;
            const deletedAt = isMessageActionsEnabled() && typeof raw.data.deletedAt === "string" ? raw.data.deletedAt : null;
            if (deletedAt) {
              patchMessages((message) => message.id === deletedId ? deleteMessageContent(message, deletedAt) : message);
            } else {
              setDeletedMessageIds((previous) => previous.includes(deletedId) ? previous : [...previous, deletedId]);
              setMessages((previous) => previous.filter((message) => message.id !== deletedId));
            }
            if (isMessageActionsEnabled()) {
              const { channelId, senderId, receiverId } = raw.data;
              const chatId = channelId ?? (senderId === userId ? receiverId : senderId);
              if (typeof chatId === "string") {
                void queryClient.invalidateQueries({ queryKey: ["chat-history", userId, channelId ? "channel" : "dm", chatId] });
              }
            }
            void queryClient.invalidateQueries({ queryKey: ["conversationSummaries", userId] });
            return;
          }

          if (
            raw.event === "group_invites.changed" ||
            raw.event === "invite.created" ||
            raw.event === "invite.updated" ||
            raw.event === "group.member_added" ||
            raw.event === "channel.member_added"
          ) {
            setInviteEvents((previous) =>
              [...previous, raw as GroupInviteRealtimeEvent].slice(-100)
            );
            return;
          }

          /* =========================
             CHANNEL CREATED EVENT
          ========================== */
          if (raw.event === "channel.created" && raw.data && onChannelCreated) {
            onChannelCreated(raw.data as WSChannelCreatedEvent["data"]);
            return;
          }

          /* =========================
             ACK EVENT (FIXED)
          ========================== */
          if (raw.event === "ack" && raw.data) {
            const { messageId, status } = raw.data;

            setMessages((prev) => {
              if (!isValidStatus(status)) return prev;

              const id = String(messageId);
              return prev.map((m) => (m.id === id ? { ...m, status } : m));
            });

            return;
          }

          /* =========================
             MESSAGE EVENT
          ========================== */
          if (isMessageActionsEnabled() && raw.event === "message.edited" && raw.data) {
            const { id, content, editedAt } = raw.data;
            if (typeof id !== "string" || typeof content !== "string" || typeof editedAt !== "string") return;
            const timestamp = Date.parse(editedAt);
            if (!Number.isFinite(timestamp)) return;
            patchMessages((message) => applyMessageRevision(message, id, content, editedAt));
            void queryClient.invalidateQueries({ queryKey: ["conversationSummaries", userId] });
            return;
          }
          if (isMessageActionsEnabled() && raw.event === "message.removal_requested" && raw.data?.senderId === userId) {
            patchMessages((message) => message.id === raw.data.messageId && !message.deletedAt
              ? { ...message, removalRequested: true } : message);
            return;
          }
          if (raw.event === "message" && raw.data) {
            const m = raw.data;

            const message: Message = {
              id: m.id,
              type: m.type,
              content: m.content,
              createdAt: m.createdAt,
              isOptimistic: false,
              sender: m.sender,
              channelId: m.channelId ?? undefined,
              receiverId: m.receiverId ?? undefined,
              isMine: m.sender?.id === userId,
              status: "sent",
              fileUrl: m.fileUrl ?? undefined,
              filePreviewUrl: m.filePreviewUrl ?? undefined,
              fileName: m.fileName ?? undefined,
              fileSize: m.fileSize ?? undefined,
              mimeType: m.mimeType ?? undefined,
              replyToId: m.replyToId ?? undefined,
              editedAt: m.editedAt ?? undefined,
            };

            setMessages((prev) =>
              prev.some((existing) => existing.id === message.id) ? prev : [...prev, message],
            );

            return;
          }

          /* =========================
             STATUS (LEGACY FIXED)
          ========================== */
          if (raw.type === "message.status") {
            const messageId = raw.message_id || raw.messageId;
            const status = raw.status;

            if (messageId && isValidStatus(status)) {
              const id = String(messageId);

              setMessages((prev) =>
                prev.map((m) => (m.id === id ? { ...m, status } : m)),
              );
              if (status === "read") {
                void queryClient.invalidateQueries({ queryKey: ["conversationSummaries", userId] });
              }
            }

            return;
          }
        } catch (err) {
          console.warn("[WS] invalid JSON:", e.data, err);
        }
      };

      ws.onclose = async () => {
        if (stopped || wsRef.current !== ws) return;
        setConnected(false);
        wsRef.current = null;
        if (!opened) {
          try {
            const response = await fetch(new URL("/api/me", env.NEXT_PUBLIC_API_URL), {
              credentials: "include",
            });
            if (!stopped && response.status === 401 && response.headers.get("X-Token-Expired") === "true") {
              await refreshToken();
            }
          } catch {
            // A failed session probe can be retried after the backoff.
          }
        }
        if (!stopped) {
          reconnectRef.current = window.setTimeout(connect, reconnectDelay);
          reconnectDelay = Math.min(reconnectDelay * 2, 30_000);
        }
      };
    };

    connect();

    return () => {
      stopped = true;

      if (reconnectRef.current) {
        window.clearTimeout(reconnectRef.current);
      }

      const socket = wsRef.current;
      wsRef.current = null;
      socket?.close();
    };
  }, [userId, queryClient]);

  /* =========================
     Send Helpers
  ========================== */

  const sendOutgoing = (outgoing: OutgoingWSMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(outgoing));
      return true;
    }

    outgoingQueue.current.push(outgoing);
    return false;
  };

  async function sendMessage(msg: SendMessagePayload) {
    const saved = await sendChatMessage(msg);
    if (!saved?.id) throw new Error("Onechat did not confirm the saved message.");
    if (activeUserId.current !== userId) return;
    const message: Message = {
      ...saved,
      isMine: true,
      channelId: msg.type === "channel" ? msg.channelId : undefined,
      receiverId: msg.type === "dm" ? msg.receiverId : undefined,
      status: saved.status ?? "sent",
    };
    setMessages((prev) =>
      prev.some((existing) => existing.id === message.id) ? prev : [...prev, message],
    );
  }

  function sendDelivered(messageId: string) {
    sendOutgoing({ type: "delivered", messageId });
  }

  function sendRead(messageId: string) {
    sendOutgoing({ type: "read", messageId });
  }
  function joinChannel(channelId: string) {
    sendOutgoing({ type: "join_channel", channelId });
  }

  function leaveChannel(channelId: string) {
    sendOutgoing({ type: "leave_channel", channelId });
  }

  function startTyping(channelId: string) {
    sendOutgoing({ type: "typing_start", channelId });
  }

  function stopTyping(channelId: string) {
    sendOutgoing({ type: "typing_stop", channelId });
  }

  function getTypingUsers(channelId: string) {
    return typing[channelId] || [];
  }

  return {
    connected,
    messages,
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
