"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { Channel } from "@/src/types/channel";
import { Friends } from "@/src/types/friends";
import { Message, PaginatedMessages } from "@/src/features/Chat/types/messages";
import { chatApi } from "@/src/lib/api";
import { uploadChatFile } from "@/src/lib/files/api";
import { deleteChatMessage, getMessageActions, reviseChatMessage, type MessageEditVersion, type SendMessagePayload } from "@/src/features/Chat/api/messageApi";

import { ApiError } from "@/src/lib/api/handleResponse";
import { applyMessageRevision, compareEditTimes, deleteMessageContent } from "@/src/features/Chat/utils/messageRevision";
import { isMessageActionsEnabled } from "@/src/features/Chat/utils/featureFlag";

const HISTORY_PAGE_SIZE = 50;
const HISTORY_STALE_TIME = 5 * 60_000;
const HISTORY_CACHE_TIME = 30 * 60_000;

type HistoryData = InfiniteData<PaginatedMessages, string | null>;

interface UseChatLogicProps {
    channel: Channel | null;
    friend: Friends | null;
    currentUser?: { id?: string } | null;
    messages: Message[];
    deletedMessageIds?: string[];
    sendMessage: (msg: SendMessagePayload) => Promise<void>;
    connected: boolean;
    sendDelivered?: (messageId: string) => void;
}

export function useChatLogic({
    channel,
    friend,
    currentUser,
    messages,
    deletedMessageIds = [],
    sendMessage,
    connected,
    sendDelivered,
}: UseChatLogicProps) {
    const queryClient = useQueryClient();
    const [legacyInput, setLegacyInput] = useState("");
    const [edit, setEdit] = useState<{ key: string; message: Message; text: string } | null>(null);
    const [drafts, setDrafts] = useState<Record<string, { input: string; reply?: Message }>>({});
    const [uploading, setUploading] = useState(false);
    const [locallyHiddenIds, setLocallyHiddenIds] = useState<string[]>([]);
    const [deleteError, setDeleteError] = useState("");
    const [sendError, setSendError] = useState("");
    const [sending, setSending] = useState(false);
    const sendingRef = useRef(false);

    const containerRef = useRef<HTMLDivElement>(null!);
    const endRef = useRef<HTMLDivElement>(null!);

    const previousLastMessageIdRef = useRef<string | null>(null);
    const activeChatKey = channel ? `channel:${channel.id}` : friend ? `dm:${friend.id}` : "";
    const actionsEnabled = isMessageActionsEnabled();
    const draftKey = `${currentUser?.id ?? ""}:${activeChatKey}`;
    const activeEdit = actionsEnabled && edit?.key === draftKey ? edit : null;
    const savedReply = actionsEnabled ? drafts[draftKey]?.reply : undefined;
    function setInput(value: string | ((previous: string) => string)) {
        if (editing) {
            setEdit({ ...editing, text: typeof value === "function" ? value(editing.text) : value });
            return;
        }
        if (!actionsEnabled) {
            setLegacyInput(value);
            return;
        }
        setDrafts((previous) => {
            const draft = previous[draftKey] ?? { input: "" };
            return { ...previous, [draftKey]: { ...draft, input: typeof value === "function" ? value(draft.input) : value } };
        });
    }
    function setReply(message?: Message) {
        setEdit(null);
        setDrafts((previous) => ({
            ...previous,
            [draftKey]: { input: previous[draftKey]?.input ?? "", reply: message },
        }));
    }
    function clearSentReply(id: string | undefined) {
        if (!id) return;
        setDrafts((previous) => {
            const draft = previous[draftKey];
            return draft?.reply?.id === id ? { ...previous, [draftKey]: { input: draft.input } } : previous;
        });
    }
    function startEdit(message: Message) {
        if (!actionsEnabled || !canEditMessage(message) || sendingRef.current || uploading) return;
        setSendError("");
        setEdit({ key: draftKey, message, text: message.content });
    }

    function cancelEdit() {
        setEdit(null);
        setSendError("");
    }

    const activeChatKeyRef = useRef(activeChatKey);
    useEffect(() => {
      activeChatKeyRef.current = activeChatKey;
      setSendError("");
    }, [activeChatKey]);
    const deliveredSentRef = useRef<Set<string>>(new Set());
    const readMarkerSentRef = useRef<string | null>(null);

    const userId = currentUser?.id;
    const chatType = channel ? "channel" : friend ? "dm" : "none";
    const chatId = channel?.id ?? friend?.id ?? "none";

    // One cache entry per user + conversation. Switching back reads the data
    // instantly instead of clearing the screen and waiting for the network.
    const historyKey = useMemo(
        () => ["chat-history", userId ?? "anonymous", chatType, chatId] as const,
        [userId, chatType, chatId]
    );

    const historyQuery = useInfiniteQuery({
        queryKey: historyKey,
        queryFn: ({ pageParam }) => {
            const cursor = pageParam ?? undefined;
            if (channel) {
                return chatApi.getChannelHistory(channel.id, HISTORY_PAGE_SIZE, cursor);
            }
            if (friend) {
                return chatApi.getDmHistory(friend.id, HISTORY_PAGE_SIZE, cursor);
            }
            return Promise.resolve({
                messages: [],
                nextCursor: null,
                hasMore: false,
            } satisfies PaginatedMessages);
        },
        initialPageParam: null as string | null,
        getNextPageParam: (lastPage) =>
            lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
        enabled: Boolean(userId && chatId !== "none"),
        staleTime: actionsEnabled && chatType === "channel" ? 0 : HISTORY_STALE_TIME,
        gcTime: HISTORY_CACHE_TIME,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: 1,
    });

    // Pages are fetched newest-page-first, but each page is oldest→newest.
    // Flatten and sort so the UI always has one chronological list.
    const history = useMemo(() => {
        const pages = historyQuery.data?.pages ?? [];
        return mergeMessages(
            [],
            pages.flatMap((page) => page.messages ?? [])
        );
    }, [historyQuery.data]);

    const loadingHistory = historyQuery.isLoading;

    /* =========================
       Fetch Older Messages
    ========================== */
    const fetchOlder = useCallback(() => {
        if (chatId === "none" || !historyQuery.hasNextPage || historyQuery.isFetchingNextPage) {
            return;
        }

        historyQuery.fetchNextPage().catch((err) => {
            console.error("Failed to fetch older messages", err);
        });
    }, [
        chatId,
        historyQuery.fetchNextPage,
        historyQuery.hasNextPage,
        historyQuery.isFetchingNextPage,
    ]);

    useEffect(() => {
        previousLastMessageIdRef.current = null;
    }, [channel?.id, friend?.id]);

    /* =========================
       Infinite Scroll
    ========================== */
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        const handleScroll = () => {
            if (el.scrollTop <= 0) {
                fetchOlder();
            }
        };

        el.addEventListener("scroll", handleScroll, { passive: true });
        return () => el.removeEventListener("scroll", handleScroll);
    }, [fetchOlder]);

    /* =========================
       Live Messages Merge
    ========================== */
    const filteredLive = useMemo(() => {
        if (channel) {
            return messages.filter(
                (m) => m.type === "channel" && m.channelId === channel.id
            );
        }
        if (friend) {
            return messages.filter((m) => m.type === "dm" && (
                m.isMine ? m.receiverId === friend.id : m.sender?.id === friend.id
            ));
        }
        return [];
    }, [messages, channel, friend]);

    const removedIds = useMemo(
        () => new Set([...deletedMessageIds, ...locallyHiddenIds]),
        [deletedMessageIds, locallyHiddenIds]
    );

    // Confirmed WebSocket messages are written into the same React Query
    // caches the history queries use. Optimistic messages stay out of the
    // cache until the server assigns them a real ID.
    const confirmedLive = useMemo(
        () => messages.filter((m) => !m.isOptimistic && !removedIds.has(m.id)),
        [messages, removedIds]
    );

    useEffect(() => {
        if (!userId) return;

        const groups = new Map<string, { key: readonly unknown[]; messages: Message[] }>();
        for (const message of confirmedLive) {
            const key = historyKeyForMessage(userId, message);
            if (!key) continue;

            const groupId = JSON.stringify(key);
            const group = groups.get(groupId) ?? { key, messages: [] };
            group.messages.push(message);
            groups.set(groupId, group);
        }

        for (const { key, messages: batch } of groups.values()) {
            const current = queryClient.getQueryData<HistoryData>(key);
            if (!current) continue;

            const next = patchHistory(current, batch);
            if (next !== current) {
                queryClient.setQueryData(key, next);
            }
        }
    }, [confirmedLive, historyKey, historyQuery.dataUpdatedAt, queryClient, userId]);

    // A delete should disappear from every cached conversation for this user,
    // not just the one that happens to be on screen.
    useEffect(() => {
        if (!userId || removedIds.size === 0) return;

        queryClient.setQueriesData<HistoryData>(
            { queryKey: ["chat-history", userId] },
            (current) => (current ? removeMessagesFromHistory(current, removedIds) : current)
        );
    }, [queryClient, removedIds, userId]);

    const allMessages = useMemo(() => {
        return mergeMessages(history, filteredLive).filter(
            (message) => !removedIds.has(message.id)
        );
    }, [history, filteredLive, removedIds]);

    const editDeleted = !!activeEdit && (deletedMessageIds.includes(activeEdit.message.id) || locallyHiddenIds.includes(activeEdit.message.id) ||
        allMessages.some((message) => message.id === activeEdit.message.id && message.deletedAt));
    const editing = editDeleted ? null : activeEdit;
    const editHasChanges = !!editing && editing.text.trim() !== editing.message.content.trim();
    const input = editing?.text ?? (actionsEnabled ? drafts[draftKey]?.input ?? "" : legacyInput);
    const removeMessage = async (messageId: string, scope: "me" | "everyone") => {
        setDeleteError("");
        try {
            const result = await deleteChatMessage(messageId, scope, actionsEnabled);
            if (result && result.deletedAt) {
                const deletedAt = result.deletedAt;
                queryClient.setQueriesData<InfiniteData<PaginatedMessages>>(
                    { queryKey: ["chat-history", userId] },
                    (data) => data && {
                        ...data,
                        pages: data.pages.map((page) => ({
                            ...page,
                            messages: page.messages.map((message) =>
                                message.id === messageId ? deleteMessageContent(message, deletedAt) : message),
                        })),
                    },
                );
                void queryClient.invalidateQueries({ queryKey: ["chat-history", userId] });
            } else {
                setLocallyHiddenIds((previous) => previous.includes(messageId) ? previous : [...previous, messageId]);
            }
            void queryClient.invalidateQueries({ queryKey: ["conversationSummaries", userId] });
        } catch (error) {
            setDeleteError(error instanceof Error ? error.message : "Could not delete the message.");
            throw error;
        }
    };

    /* =========================
       Auto Scroll + Read/Delivered
    ========================== */
    useEffect(() => {
        if (loadingHistory) return;

        const lastMessageId =
            allMessages.length > 0
                ? allMessages[allMessages.length - 1].id
                : null;

        const isInitial = previousLastMessageIdRef.current === null;
        const shouldScroll =
            isInitial ||
            previousLastMessageIdRef.current !== lastMessageId;

        if (shouldScroll) {
            if (isInitial) {
                if (containerRef.current) {
                    containerRef.current.scrollTop = containerRef.current.scrollHeight;
                } else {
                    endRef.current?.scrollIntoView({ behavior: "auto" });
                }
            } else {
                endRef.current?.scrollIntoView({ behavior: "smooth" });
            }
        }

        previousLastMessageIdRef.current = lastMessageId;
    }, [allMessages, loadingHistory, channel?.id, friend?.id]);

    useEffect(() => {
        if (!connected || !friend?.id || loadingHistory || !sendDelivered) return;
        const sendReceipt = () => {
            if (document.visibilityState === "visible" && containerRef.current?.getClientRects().length) return;
            const next = allMessages.find((message) => !message.deletedAt && !message.isMine && !message.isOptimistic &&
                message.status !== "read" && message.status !== "delivered" &&
                !deliveredSentRef.current.has(message.id));
            if (!next) return;
            sendDelivered(next.id);
            deliveredSentRef.current.add(next.id);
        };
        // Stay below the server's shared read and delivery receipt rate limit.
        const timer = window.setInterval(sendReceipt, 125);
        return () => window.clearInterval(timer);
    }, [allMessages, connected, friend?.id, loadingHistory, sendDelivered]);

    useEffect(() => {
        if (!userId || chatType === "none" || loadingHistory) return;
        const newest = allMessages.findLast((message) => !message.deletedAt && !message.isMine && !message.isOptimistic);
        const timeline = containerRef.current;
        if (!newest || !timeline) return;
        const readKey = `${userId}:${activeChatKey}:${newest.id}`;
        const saveRead = chatType === "channel" ? chatApi.markChannelRead : chatApi.markDmRead;
        const markRead = () => {
            if (document.visibilityState !== "visible" || !timeline.getClientRects().length ||
                timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight > 24 ||
                readMarkerSentRef.current === readKey) return;
            readMarkerSentRef.current = readKey;
            void saveRead(chatId, newest.id).then(() => {
                return queryClient.invalidateQueries({ queryKey: ["conversationSummaries", userId] });
            }).catch(() => {
                if (readMarkerSentRef.current === readKey) readMarkerSentRef.current = null;
            });
        };
        const frame = requestAnimationFrame(markRead);
        timeline.addEventListener("scroll", markRead, { passive: true });
        document.addEventListener("visibilitychange", markRead);
        window.addEventListener("online", markRead);
        return () => {
            cancelAnimationFrame(frame);
            timeline.removeEventListener("scroll", markRead);
            document.removeEventListener("visibilitychange", markRead);
            window.removeEventListener("online", markRead);
        };
    }, [activeChatKey, allMessages, chatId, chatType, loadingHistory, queryClient, userId]);

    const replyRemoved = !!savedReply && (removedIds.has(savedReply.id) ||
        allMessages.some((message) => message.id === savedReply.id && message.deletedAt));
    const replyTarget = replyRemoved || editing ? undefined : allMessages.find((message) => message.id === savedReply?.id) ?? savedReply;

    async function findQuotedMessage(id: string): Promise<boolean> {
        if (removedIds.has(id)) return false;
        if (allMessages.some((message) => message.id === id)) return true;
        const chat = activeChatKey;
        try {
            await getMessageActions(id);
            let more = historyQuery.hasNextPage;
            while (more && activeChatKeyRef.current === chat) {
                const result = await historyQuery.fetchNextPage({ cancelRefetch: false });
                if (result.isError) return false;
                if (result.data?.pages.some((page) => page.messages.some((message) => message.id === id))) {
                    return activeChatKeyRef.current === chat;
                }
                more = result.hasNextPage;
            }
        } catch {
            return false;
        }
        return false;
    }

    const handleUpload = async (file: File, captionOverride?: string) => {
        if (!channel && !friend) throw new Error("Select a chat before attaching a file.");
        if (editing) throw new Error("Finish editing before attaching a file.");
        const targetKey = activeChatKey;
        const caption = captionOverride !== undefined ? captionOverride : input;
        setUploading(true);
        try {
            const message = await uploadChatFile(file, channel
                ? { type: "channel", channelId: channel.id }
                : { type: "dm", receiverId: friend!.id }, caption, replyTarget?.id);
            clearSentReply(replyTarget?.id);
            if (activeChatKeyRef.current === targetKey) {
                const uploaded: Message = { ...message, isMine: true, status: "sent" };
                queryClient.setQueryData<HistoryData>(historyKey, (old) =>
                    old ? patchHistory(old, [uploaded]) : old
                );
                if (captionOverride === undefined) {
                    setInput("");
                }
            }
            return message;
        } catch (error) {
            if (error instanceof Error && error.message.trim() === "Original message is unavailable.") {
                clearSentReply(replyTarget?.id);
            }
            throw error;
        } finally {
            setUploading(false);
        }
    };

    /* =========================
       Send Message
    ========================== */
    const sendText = async (content: string): Promise<boolean> => {
        if (editing || !content.trim() || (!channel && !friend) || sendingRef.current) return false;
        sendingRef.current = true;
        setSending(true);
        setSendError("");
        const target = activeChatKey;
        try {
            await sendMessage(channel
                ? { type: "channel", channelId: channel.id, content, replyToId: replyTarget?.id }
                : { type: "dm", receiverId: friend!.id, content, replyToId: replyTarget?.id });
            clearSentReply(replyTarget?.id);
            return true;
        } catch (error) {
            if (error instanceof Error && error.message.trim() === "Original message is unavailable.") {
                clearSentReply(replyTarget?.id);
            }
            if (activeChatKeyRef.current === target) {
                setSendError(error instanceof Error && !(error instanceof TypeError)
                    ? error.message
                    : "Could not confirm the send. Check the conversation before retrying.");
            }
            return false;
        } finally {
            sendingRef.current = false;
            setSending(false);
        }
    };

    const saveEdit = async () => {
        if (!editing || sendingRef.current || !connected) return;
        const { message, text } = editing;
        const content = text.trim();
        if (!editHasChanges) {
            cancelEdit();
            return;
        }
        if (!content && !message.fileUrl) return;
        if (new TextEncoder().encode(content).length > 4096) {
            setSendError("Message must contain no more than 4096 bytes.");
            return;
        }
        const patch = (version: MessageEditVersion) => {
            const revised = applyMessageRevision(message, message.id, version.content, version.editedAt);
            queryClient.setQueryData<HistoryData>(historyKey, (old) => old ? patchHistory(old, [revised]) : old);
            void queryClient.invalidateQueries({ queryKey: ["conversationSummaries", userId] });
            return revised;
        };
        sendingRef.current = true;
        setSending(true);
        setSendError("");
        try {
            patch(await reviseChatMessage(message.id, content, message.editedAt));
            setEdit(null);
        } catch (error) {
            if (error instanceof ApiError && error.status === 409 && isEditVersion(error.data)) {
                const latest = patch(error.data);
                setEdit((current) => current?.message.id === message.id ? { ...current, message: latest } : current);
                setSendError("This message changed on another device. Review the latest text and save again.");
            } else if (error instanceof ApiError && error.status === 404) {
                setEdit(null);
                setSendError("This message is no longer available.");
            } else {
                setSendError(error instanceof Error ? error.message : "Could not save the edit. Try again.");
            }
        } finally {
            sendingRef.current = false;
            setSending(false);
        }
    };

    const handleSend = async () => {
        if (editing) return saveEdit();
        const target = activeChatKey;
        const draft = input;
        if (await sendText(draft) && activeChatKeyRef.current === target) {
            setInput((current) => current === draft ? "" : current);
        }
    };

    return {
        input,
        setInput,
        editing: editing?.message,
        editDeleted,
        editHasChanges,
        cancelEdit,
        startEdit,
        editLatest: () => {
            if (!actionsEnabled) return false;
            const message = [...allMessages].reverse().find(canEditMessage);
            if (!message) return false;
            startEdit(message);
            return true;
        },
        replyTarget,
        replyRemoved,
        setReply,
        findQuotedMessage,
        allMessages,
        deleteError,
        removeMessage,
        loadingHistory,
        historyError: historyQuery.isError,
        retryHistory: () => { void historyQuery.refetch(); },
        containerRef,
        endRef,
        handleSend,
        sendText,
        sendError,
        sending,
        handleUpload,
        uploading,
    };
}

function mergeMessages(current: Message[], incoming: Message[]): Message[] {
    const byId = new Map(current.map((message) => [message.id, message]));
    for (const message of incoming) {
        const existing = byId.get(message.id);
        const merged = { ...existing, ...message };
        const deletedAt = existing?.deletedAt ?? message.deletedAt;
        if (deletedAt) {
            byId.set(message.id, deleteMessageContent(merged, deletedAt));
            continue;
        }
        merged.removalRequested = existing?.removalRequested || message.removalRequested;
        if (existing && compareEditTimes(existing.editedAt, message.editedAt) > 0) {
            merged.content = existing.content;
            merged.editedAt = existing.editedAt;
        }
        byId.set(message.id, merged);
    }
    return [...byId.values()].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

function historyKeyForMessage(userId: string, message: Message): readonly unknown[] | null {
    if (message.type === "channel" && message.channelId) {
        return ["chat-history", userId, "channel", message.channelId];
    }

    if (message.type === "dm") {
        const partnerId = message.isMine ? message.receiverId : message.sender?.id;
        if (partnerId) {
            return ["chat-history", userId, "dm", partnerId];
        }
    }

    return null;
}

function patchHistory(data: HistoryData, incoming: Message[]): HistoryData {
    if (incoming.length === 0 || data.pages.length === 0) return data;

    const pending = new Map(incoming.map((message) => [message.id, message]));
    let changed = false;

    const pages = data.pages.map((page) => {
        let pageChanged = false;
        const messages = (page.messages ?? []).map((existing) => {
            const patch = pending.get(existing.id);
            if (!patch) return existing;

            pending.delete(existing.id);
            const status = patch.status ?? existing.status;
            if (existing.deletedAt) return existing;
            if (patch.deletedAt) {
                pageChanged = true;
                return deleteMessageContent(existing, patch.deletedAt);
            }
            const edited = patch.editedAt ? applyMessageRevision(existing, patch.id, patch.content, patch.editedAt) : existing;
            const removalRequested = existing.removalRequested || patch.removalRequested;
            if (status === existing.status && edited === existing && removalRequested === existing.removalRequested) return existing;

            pageChanged = true;
            return { ...edited, status, removalRequested };
        });

        if (!pageChanged) return page;
        changed = true;
        return { ...page, messages };
    });

    // Messages that are not in the cache yet belong to the newest page.
    if (pending.size > 0 && pages.length > 0) {
        const newestPage = pages[0];
        pages[0] = {
            ...newestPage,
            messages: mergeMessages(newestPage.messages ?? [], [...pending.values()]),
        };
        changed = true;
    }

    return changed ? { ...data, pages } : data;
}

function removeMessagesFromHistory(data: HistoryData, removedIds: Set<string>): HistoryData {
    let changed = false;

    const pages = data.pages.map((page) => {
        const existing = page.messages ?? [];
        const messages = existing.filter((message) => !removedIds.has(message.id));
        if (messages.length === existing.length) return page;

        changed = true;
        return { ...page, messages };
    });

    return changed ? { ...data, pages } : data;
}


function isEditVersion(value: unknown): value is MessageEditVersion {
    if (!value || typeof value !== "object") return false;
    const version = value as Partial<MessageEditVersion>;
    return typeof version.content === "string" &&
        (version.editedAt === null || typeof version.editedAt === "string" && Number.isFinite(Date.parse(version.editedAt)));
}

function canEditMessage(message: Message): boolean {
    if (!message.isMine || message.isOptimistic || message.deletedAt) return false;
    if (message.fileUrl) {
        return !message.mimeType?.startsWith("audio/") && !message.fileName?.toLowerCase().endsWith(".m4a");
    }
    return !!message.content.trim() && !message.content.startsWith("onechat-poll-v1\n");
}
