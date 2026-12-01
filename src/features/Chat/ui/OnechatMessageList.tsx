"use client";

import React, { useMemo, useEffect, useRef, useState } from "react";
import {
  Download,
  File as FileIcon,
  MoreHorizontal,
  Trash2,
  Check,
  CheckCheck,
  Play,
  Pause,
  Mic,
  Image as ImageIcon,
  Loader2,
  MapPin,
  ExternalLink,
} from "lucide-react";
import { Message } from "@/src/features/Chat/types/messages";
import { Plan } from "@/src/features/Chat/types/plans";
import ChatSkeleton from "@/src/features/Chat/loading/ChatSkeleton";
import { OnechatPlanCard } from "./OnechatPlanCard";
import { parseJamMessage } from "@/src/features/Jam/utils/jamMessage";
import { OnechatJamCard } from "@/src/features/Jam/ui/OnechatJamCard";
import { VoiceMessagePlayer } from "./VoiceMessagePlayer";
import { MessageActionMenu } from "./MessageActionMenu";
import { replyPreview } from "@/src/features/Chat/utils/replyPreview";
import { isMessageActionsEnabled } from "@/src/features/Chat/utils/featureFlag";
import {
  GoogleMapsPreviewCard,
  parseGoogleMapsLink,
} from "@/src/features/Chat/utils/mapsLink";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/shared/components/ui/dropdown-menu";

interface ChatTimelineItem {
  id: string;
  type: "message" | "plan";
  time: number;
  message?: Message;
  plan?: Plan;
}

interface OnechatMessageListProps {
  messages: Message[];
  plans: Plan[];
  loading: boolean;
  historyError: boolean;
  onRetryHistory: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  endRef: React.RefObject<HTMLDivElement | null>;
  isChannel?: boolean;
  typingNames?: string[];
  seenCount?: number;
  currentUserId?: string;
  onDeleteMessage?: (message: Message, scope: "me" | "everyone") => void;
  onReply?: (message: Message) => void;
  onEdit?: (message: Message) => void;
  findQuotedMessage?: (id: string) => Promise<boolean>;
  deletedMessageIds?: string[];
  onPlanChanged?: (plan: Plan) => void;
  onPlanDeleted?: (planId: string) => void;
  refreshToken?: number;
}

export function OnechatMessageList({
  messages = [],
  plans = [],
  loading,
  historyError,
  onRetryHistory,
  containerRef,
  endRef,
  isChannel = false,
  typingNames = [],
  seenCount = 0,
  currentUserId,
  onDeleteMessage,
  onReply,
  onEdit,
  findQuotedMessage,
  deletedMessageIds,
  onPlanChanged,
  onPlanDeleted,
  refreshToken = 0,
}: OnechatMessageListProps) {
  const actionsEnabled = isMessageActionsEnabled();
  const messageById = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages]);
  const [jumpTarget, setJumpTarget] = useState<string>();
  const [returnTarget, setReturnTarget] = useState<string>();
  const [unavailable, setUnavailable] = useState<string>();
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!jumpTarget || !messageById.has(jumpTarget)) return;
    document.getElementById(`message-${jumpTarget}`)?.scrollIntoView({ block: "center" });
    const timer = window.setTimeout(() => setJumpTarget(undefined), 1500);
    return () => window.clearTimeout(timer);
  }, [jumpTarget, messageById]);

  async function jumpToOriginal(id: string, replyId: string) {
    if (locating) return;
    setLocating(true);
    const found = messageById.has(id) || await findQuotedMessage?.(id);
    setLocating(false);
    if (found) {
      setReturnTarget(replyId);
      setJumpTarget(id);
    } else setUnavailable(id);
  }

  // Merge messages and plans chronologically
  const timelineItems = useMemo<ChatTimelineItem[]>(() => {
    const items: ChatTimelineItem[] = [];

    messages.forEach((m) => {
      items.push({
        id: `msg-${m.id}`,
        type: "message",
        time: new Date(m.createdAt).getTime(),
        message: m,
      });
    });

    plans.forEach((p) => {
      items.push({
        id: `plan-${p.id}`,
        type: "plan",
        time: new Date(p.createdAt).getTime(),
        plan: p,
      });
    });

    return items.sort((a, b) => a.time - b.time);
  }, [messages, plans]);

  const getDayLabel = (dateNum: number) => {
    const d = new Date(dateNum);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (d.toDateString() === today.toDateString()) return "Today";
    if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
    return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  };

  const formatMessageTime = (dateNum: number) => {
    return new Date(dateNum).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  };

  const latestItemId = timelineItems[timelineItems.length - 1]?.id ?? null;
  const previousLatestItemId = useRef<string | null>(null);

  // Ensure the timeline scrolls down when the conversation loads or a new
  // message/plan arrives at the bottom. Loading older pages prepends items,
  // so the latest item ID stays the same and the viewport does not jump.
  useEffect(() => {
    const el = containerRef?.current;
    if (!el) return;

    if (!loading) {
      const isInitial = previousLatestItemId.current === null;
      const hasNewLatestItem = latestItemId !== previousLatestItemId.current;

      if (timelineItems.length > 0 && (isInitial || hasNewLatestItem)) {
        el.scrollTop = el.scrollHeight;
      }

      previousLatestItemId.current = latestItemId;
    }

    const observer = new ResizeObserver(() => {
      // If user is near bottom (within 450px) or while content is initially loading, keep pinned to bottom
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (distanceFromBottom < 450 || loading) {
        el.scrollTop = el.scrollHeight;
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, latestItemId, timelineItems.length, containerRef]);

  return (
    <div
      ref={containerRef as React.RefObject<HTMLDivElement>}
      className="oc-messages-timeline oc-scroll"
      role="log"
      aria-label="Messages timeline"
    >
      {historyError && (
        <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm" role="status">
          <span>Couldn’t load saved messages.</span>
          <button type="button" onClick={onRetryHistory} className="underline">Retry</button>
        </div>
      )}
      {loading && timelineItems.length === 0 ? (
        <ChatSkeleton />
      ) : timelineItems.length === 0 ? (
        !historyError && <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[#71717a]">
          <div className="w-12 h-12 rounded-full border border-[var(--oc-border)] bg-[var(--oc-bg-surface)] flex items-center justify-center text-[var(--oc-accent)] mb-3">
            💬
          </div>
          <p className="text-sm font-medium text-[#f4f4f5]">Start a conversation</p>
          <p className="text-xs text-[#71717a] mt-1">Send a message below to begin chatting.</p>
        </div>
      ) : (
        <>
          {timelineItems.map((item, index) => {
            const previous = timelineItems[index - 1];
            const isNewDay =
              !previous ||
              new Date(previous.time).toDateString() !== new Date(item.time).toDateString();

            return (
              <React.Fragment key={item.id}>
                {/* Date Divider with horizontal line */}
                {isNewDay && (
                  <div className="flex items-center justify-center my-3">
                    <span className="px-3.5 py-1 rounded-full bg-[#181a1f] border border-[#22242a] text-[#9ba1a6] text-[11px] font-medium shadow-sm">
                      {getDayLabel(item.time)}
                    </span>
                  </div>
                )}

                {actionsEnabled && item.message && (
                  <div
                    id={`message-${item.message.id}`}
                    className={jumpTarget === item.message.id ? "my-1 border-t-2 border-[#A78BFA]" : "h-0"}
                  />
                )}
                {actionsEnabled && item.message?.replyToId && (() => {
                  const reply = item.message;
                  const parentId = reply.replyToId!;
                  const original = messageById.get(parentId);
                  const deleted = !!original?.deletedAt;
                  const canOpen = !deleted && !deletedMessageIds?.includes(parentId) && unavailable !== parentId;
                  return (
                    <div className={`mb-1 flex ${reply.isMine ? "justify-end" : "justify-start"}`}>
                      <button
                        type="button"
                        disabled={!canOpen || locating}
                        onClick={() => { void jumpToOriginal(parentId, reply.id); }}
                        className="min-w-0 max-w-[75%] rounded-lg border-l-2 border-[#A78BFA] bg-[#1c1c20] px-3 py-2 text-left text-xs"
                      >
                        {original && <span className="block truncate font-semibold text-[#A78BFA]">{original.isMine ? "You" : original.sender?.name || "Message"}</span>}
                        <span className="line-clamp-2 text-[#d4d4d8]">
                          {deleted ? "Original message deleted" : original ? replyPreview(original) : canOpen ? "Earlier message" : "Message unavailable"}
                        </span>
                      </button>
                    </div>
                  );
                })()}
                {/* Render Dedicated Plan Card in Timeline */}
                {item.type === "plan" && item.plan ? (
                  <div className="w-full my-1">
                    <OnechatPlanCard
                      plan={item.plan}
                      currentUserId={currentUserId}
                      onPlanChanged={onPlanChanged}
                      onPlanDeleted={onPlanDeleted}
                      refreshToken={refreshToken}
                    />
                    <div className="text-[11px] text-[#71717a] mt-1 pl-1">
                      {formatMessageTime(item.time)}
                    </div>
                  </div>
                ) : item.type === "message" && item.message ? (
                  item.message.deletedAt ? (
                    <p className={`my-1 text-sm italic text-[#a1a1aa] ${item.message.isMine ? "text-right" : "text-left"}`}>
                      {item.message.isMine ? "You deleted this message" : "This message was deleted"}
                    </p>
                  ) : parseJamMessage(item.message.content) ? (
                    <div
                      className={`w-full my-2 flex flex-col ${
                        item.message.isMine ? "items-end" : "items-start"
                      }`}
                    >
                      <OnechatJamCard
                        station={parseJamMessage(item.message.content)!}
                        sender={item.message.sender}
                        isMine={item.message.isMine}
                        time={formatMessageTime(item.time)}
                      />
                      <div className="text-[11px] text-[#71717a] mt-1 px-1">
                        {formatMessageTime(item.time)}
                      </div>
                    </div>
                  ) : item.message.content.startsWith("Voice message") ||
                    item.message.content.startsWith("Voice note") ||
                    item.message.mimeType?.startsWith("audio/") ? (
                    <div
                      className={`w-full my-1 flex flex-col ${
                        item.message.isMine ? "items-end" : "items-start"
                      }`}
                    >
                      <VoiceMessagePlayer
                        id={item.message.id}
                        fileUrl={item.message.fileUrl}
                        content={item.message.content}
                        time={formatMessageTime(item.time)}
                        isMine={item.message.isMine}
                        status={item.message.status}
                        senderName={item.message.sender?.name}
                        isChannel={isChannel}
                      />
                    </div>
                  ) : (
                  /* Render Standard Message Bubble */
                  <div
                    className={`oc-msg-row ${
                      item.message.isMine ? "outgoing" : "incoming"
                    }`}
                  >
                    {/* Incoming Avatar on Left */}
                    {!item.message.isMine && (
                      <div className="w-8 h-8 rounded-full bg-[#1e2025] border border-[#26282f] text-xs font-bold text-[#A78BFA] flex items-center justify-center shrink-0 mt-0.5">
                        {(item.message.sender?.name || "A").slice(0, 1).toUpperCase()}
                      </div>
                    )}

                    <div
                      className={`flex flex-col ${
                        item.message.isMine ? "items-end" : "items-start"
                      } max-w-[78%]`}
                    >
                      {/* Sender name for channel messages */}
                      {isChannel && !item.message.isMine && (
                        <span className="text-[11px] font-semibold text-[#A78BFA] mb-1 pl-1">
                          {item.message.sender?.name || "Member"}
                        </span>
                      )}

                      {/* Rich Media Mockup Attachment or Bubble */}
                      {item.message.fileUrl &&
                      item.message.filePreviewUrl &&
                      isInlineImage(item.message.mimeType) ? (
                        <div
                          className={`p-1.5 rounded-[12px] shadow-sm overflow-hidden flex flex-col gap-2 max-w-sm border ${
                            item.message.isMine
                              ? "bg-[#6E53CC] border-[#7E64E0]/40 text-white rounded-br-[2px] shadow-[0_2px_10px_rgba(110,83,204,0.3)]"
                              : "bg-[#1F1F1F] border-[#333338] text-[#f0f2f5] rounded-bl-[2px]"
                          }`}
                        >
                          <InlineImageAttachment
                            src={`${process.env.NEXT_PUBLIC_API_URL}${item.message.filePreviewUrl || item.message.fileUrl}`}
                            fileName={item.message.fileName}
                            fileSize={item.message.fileSize}
                          />
                          {item.message.content && (
                            <div className="px-2 pb-1">
                              <p className="text-sm leading-relaxed">{item.message.content}</p>
                              <div className="flex justify-end items-center gap-1 mt-1">
                                <span
                                  className={`text-[11px] ${
                                    item.message.isMine ? "text-white/80" : "text-[#9ba1a6]"
                                  }`}
                                >
                                  {formatMessageTime(item.time)}
                                </span>
                                {item.message.isMine && (
                                  <CheckCheck size={14} className="text-white" />
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="oc-msg-bubble group">
                          {/* File Attachment Pill */}
                          {item.message.fileUrl && (
                            <div className="flex items-center gap-2 p-2 rounded-lg bg-[#18181c] border border-[#25252b] mb-2">
                              <FileIcon size={18} className="text-[#f4f4f5] shrink-0" />
                              <div className="min-w-0 flex-1 text-xs">
                                <span className="block truncate font-medium text-[#f4f4f5]">
                                  {item.message.fileName || "Attachment"}
                                </span>
                                <span className="text-[#71717a]">
                                  {formatFileSize(item.message.fileSize)}
                                </span>
                              </div>
                              <a
                                href={`${process.env.NEXT_PUBLIC_API_URL}${item.message.fileUrl}`}
                                download
                                className="p-1 text-[#a1a1aa] hover:text-[#f4f4f5]"
                              >
                                <Download size={15} />
                              </a>
                            </div>
                          )}

                          {/* Text Content / Maps Preview / Place Card with Inline Float Timestamp */}
                          {(() => {
                            const parsedMapsLink = item.message.content
                              ? parseGoogleMapsLink(item.message.content)
                              : null;

                            if (parsedMapsLink) {
                              return (
                                <div className="space-y-2">
                                  <GoogleMapsPreviewCard
                                    parsed={parsedMapsLink}
                                    variant="bubble"
                                    isMine={item.message.isMine}
                                  />

                                  <div className="oc-msg-body">
                                    <span className="oc-msg-text">
                                      {renderMessageTextWithLinks(
                                        parsedMapsLink.label
                                          ? parsedMapsLink.url
                                          : item.message.content!
                                      )}
                                    </span>

                                    <span className="oc-msg-meta">
                                      <span className="oc-msg-time">
                                        {formatMessageTime(item.time)}
                                      </span>
                                      {item.message.isMine && (
                                        <span className="oc-msg-status">
                                          {item.message.status === "read" ? (
                                            <CheckCheck size={13} className="text-[#E9D5FF]" />
                                          ) : item.message.status === "delivered" ? (
                                            <CheckCheck size={13} className="opacity-90" />
                                          ) : (
                                            <Check size={13} className="opacity-75" />
                                          )}
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                </div>
                              );
                            }

                            const parsedPlace = item.message.content
                              ? parsePlaceMessage(item.message.content)
                              : null;

                            if (parsedPlace) {
                              return (
                                <div className="space-y-1.5">
                                  <a
                                    href={parsedPlace.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                                      item.message.isMine
                                        ? "bg-black/20 border-white/20 hover:bg-black/30 text-white"
                                        : "bg-[#17171B] border-[#2C2C36] hover:border-[#6E53CC]/60 text-[#F4F4F5]"
                                    }`}
                                  >
                                    {/* Google Maps Style Pin Badge */}
                                    <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center shrink-0 shadow-xs">
                                      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
                                        <path fill="#EA4335" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                                        <path fill="#4285F4" d="M12 2v7h7c0-3.87-3.13-7-7-7z" opacity="0.9" />
                                        <path fill="#FBBC04" d="M5 9c0 2.13 1.07 4.74 2.55 7.11L12 9H5z" opacity="0.9" />
                                        <path fill="#34A853" d="M7.55 16.11C9.5 19.22 12 22 12 22s2.5-2.78 4.45-5.89L12 9l-4.45 7.11z" opacity="0.9" />
                                        <circle cx="12" cy="9" r="2.7" fill="#FFFFFF" />
                                      </svg>
                                    </div>

                                    <div className="min-w-0 flex-1">
                                      <span className="block text-xs sm:text-sm font-semibold underline underline-offset-2 truncate">
                                        {parsedPlace.name}
                                      </span>
                                      <span
                                        className={`mt-0.5 inline-flex items-center gap-1 text-[11px] ${
                                          item.message.isMine ? "text-white/80" : "text-[#A78BFA]"
                                        }`}
                                      >
                                        <MapPin size={11} />
                                        <span>Open in Google Maps</span>
                                        <ExternalLink size={10} />
                                      </span>
                                    </div>
                                  </a>

                                  {parsedPlace.note && (
                                    <div className="whitespace-pre-wrap break-words">
                                      {renderMessageTextWithLinks(parsedPlace.note)}
                                    </div>
                                  )}

                                  <div className="flex justify-end items-center gap-1">
                                    <span className="oc-msg-time">
                                      {formatMessageTime(item.time)}
                                    </span>
                                    {item.message.isMine && (
                                      <span className="oc-msg-status">
                                        {item.message.status === "read" ? (
                                          <CheckCheck size={13} className="text-[#E9D5FF]" />
                                        ) : item.message.status === "delivered" ? (
                                          <CheckCheck size={13} className="opacity-90" />
                                        ) : (
                                          <Check size={13} className="opacity-75" />
                                        )}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div className="oc-msg-body">
                                {item.message.content && (
                                  <span className="oc-msg-text">
                                    {renderMessageTextWithLinks(item.message.content)}
                                  </span>
                                )}

                                <span className="oc-msg-meta">
                                  <span className="oc-msg-time">
                                    {formatMessageTime(item.time)}
                                  </span>
                                  {item.message.isMine && (
                                    <span className="oc-msg-status">
                                      {item.message.status === "read" ? (
                                        <CheckCheck size={13} className="text-[#E9D5FF]" />
                                      ) : item.message.status === "delivered" ? (
                                        <CheckCheck size={13} className="opacity-90" />
                                      ) : (
                                        <Check size={13} className="opacity-75" />
                                      )}
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                  )
                ) : null}
                {actionsEnabled && item.message?.isMine && item.message.removalRequested && !item.message.deletedAt && (
                  <p className="text-right text-xs text-[#a1a1aa]">The group owner asked you to remove this message.</p>
                )}
                {actionsEnabled && item.message?.editedAt && (
                  <time
                    dateTime={item.message.editedAt}
                    className={`block px-1 text-[11px] text-[#a1a1aa] ${item.message.isMine ? "text-right" : "text-left"}`}
                  >
                    Edited {new Date(item.message.editedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                )}
                {actionsEnabled && currentUserId && item.message && !item.message.isOptimistic && onDeleteMessage && (
                  <MessageActionMenu key={item.message.deletedAt ?? item.message.id} message={item.message} currentUserId={currentUserId} onDelete={onDeleteMessage} onReply={onReply} onEdit={onEdit} />
                )}
              </React.Fragment>
            );
          })}

          {/* Typing Indicator Bubble (Divriots Mobile Stack Style) */}
          {typingNames.length > 0 && (
            <div className="flex items-center gap-2 self-start my-2">
              <div className="bg-[#1e2025] border border-[#26282f] px-4 py-3 rounded-[18px] rounded-bl-sm flex items-center gap-1.5 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-[#8b90a0] animate-bounce [animation-delay:0ms] [animation-duration:900ms]" />
                <span className="w-2 h-2 rounded-full bg-[#8b90a0] animate-bounce [animation-delay:180ms] [animation-duration:900ms]" />
                <span className="w-2 h-2 rounded-full bg-[#8b90a0] animate-bounce [animation-delay:360ms] [animation-duration:900ms]" />
              </div>
              <span className="text-[11px] text-[#9ba1a6] italic font-medium">
                {typingNames.join(", ")} is typing...
              </span>
            </div>
          )}
        </>
      )}

      {returnTarget && messageById.has(returnTarget) && (
        <button
          type="button"
          className="sticky bottom-2 self-center rounded-full border border-[#3c3059] bg-[#1e1a2b] px-3 py-2 text-xs text-[#eee5ff]"
          onClick={() => { setJumpTarget(returnTarget); setReturnTarget(undefined); }}
        >Back to reply</button>
      )}

      {/* Auto-scroll Anchor */}
      <div ref={endRef as React.RefObject<HTMLDivElement>} />
    </div>
  );
}

function parsePlaceMessage(
  content: string
): { name: string; url: string; note: string } | null {
  if (!content.startsWith("Place:")) return null;
  const [title, ...lines] = content.split("\n");
  const rawName = title?.replace(/^Place:\s*/i, "").trim();
  if (!rawName) return null;

  const urlIndex = lines.findIndex((line) => /^https?:\/\//i.test(line.trim()));
  const url =
    lines[urlIndex]?.trim() ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(rawName)}`;
  const note = lines.filter((_, index) => index !== urlIndex).join("\n").trim();

  return { name: rawName, url, note };
}

function renderMessageTextWithLinks(text: string): React.ReactNode {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  if (parts.length === 1) return text;

  return parts.map((part, idx) =>
    /^https?:\/\//i.test(part) ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:opacity-85 break-all"
      >
        {part}
      </a>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function InlineImageAttachment({
  src,
  fileName,
  fileSize,
}: {
  src: string;
  fileName?: string;
  fileSize?: number;
}) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");

  return (
    <div className="relative w-[260px] sm:w-[320px] max-w-full h-44 rounded-[8px] overflow-hidden bg-[#1B1B22]">
      {status !== "error" && (
        <img
          src={src}
          alt={fileName || "Image"}
          loading="lazy"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            status === "loaded" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Blurred loading / error backdrop */}
      {status !== "loaded" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1A1A24]/75 backdrop-blur-md">
          {status === "loading" ? (
            <>
              <div className="w-9 h-9 rounded-full bg-[#6E53CC]/20 border border-[#6E53CC]/40 flex items-center justify-center">
                <Loader2 size={18} className="animate-spin text-[#A78BFA]" />
              </div>
              <span className="text-[11px] font-medium text-[#C4B5FD]">
                Loading image…
              </span>
            </>
          ) : (
            <>
              <ImageIcon size={22} className="text-[#71717A]" />
              <span className="text-[11px] text-[#A1A1AA]">
                Preview unavailable
              </span>
            </>
          )}
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0c0e]/85 via-transparent to-transparent" />
      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white">
        <div className="flex items-center gap-1.5 min-w-0">
          <ImageIcon size={16} className="text-[#A78BFA] shrink-0" />
          <span className="text-xs text-white font-medium truncate">
            {fileName || "attachment.png"}
          </span>
        </div>
        <span className="text-[11px] text-white/70 shrink-0 ml-2">
          {formatFileSize(fileSize)}
        </span>
      </div>
    </div>
  );
}

function isInlineImage(mimeType?: string): boolean {
  return [
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "image/avif",
    "image/bmp",
  ].includes((mimeType || "").toLowerCase());
}

function formatFileSize(size?: number): string {
  if (typeof size !== "number") return "File";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function VoiceNoteMessage({
  content,
  time,
  isMine,
  status,
}: {
  content: string;
  time: string;
  isMine?: boolean;
  status?: string;
}) {
  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <div
      className={`px-3.5 py-2.5 rounded-[12px] shadow-sm w-full max-w-sm ${
        isMine
          ? "bg-[#6E53CC] rounded-br-[2px] text-white shadow-[0_2px_10px_rgba(110,83,204,0.3)]"
          : "bg-[#1F1F1F] rounded-bl-[2px] border border-[#333338] text-[#f0f2f5]"
      }`}
    >
      <div className="flex items-center gap-3 relative">
        <div className="relative flex-shrink-0">
          <button
            type="button"
            aria-label={isPlaying ? "Pause audio note" : "Play audio note"}
            onClick={() => setIsPlaying(!isPlaying)}
            className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-all shadow-md cursor-pointer ${
              isMine
                ? "bg-white text-[#6E53CC] hover:brightness-105"
                : "bg-[#6E53CC] text-white hover:brightness-110"
            }`}
          >
            {isPlaying ? (
              <Pause size={18} className="fill-current" />
            ) : (
              <Play size={20} className="fill-current ml-0.5" />
            )}
          </button>
          <span
            className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center shadow-sm text-[11px] ${
              isMine
                ? "bg-[#1F1F24] border border-[#333338] text-[#A78BFA]"
                : "bg-[#1F1F1F] border border-[#333338] text-[#22C55E]"
            }`}
          >
            <Mic size={11} />
          </span>
        </div>

        <div className="flex-1 flex flex-col justify-center min-w-0 pr-1">
          {/* Animated waveform bars */}
          <div className="flex items-center gap-[2.5px] h-7 px-0.5 mb-1">
            {[4, 8, 14, 8, 12, 18, 10, 16, 8, 6, 12, 16, 10, 18, 12, 14, 10, 12, 6, 8, 4].map(
              (h, i) => (
                <span
                  key={i}
                  style={{ height: `${h}px` }}
                  className={`w-1 rounded-full transition-all ${
                    i < 10
                      ? isMine
                        ? "bg-white"
                        : "bg-[#6E53CC]"
                      : isMine
                      ? "bg-white/45"
                      : "bg-[#8b90a0]/40"
                  } ${isPlaying ? "animate-pulse" : ""}`}
                />
              )
            )}
          </div>

          <div
            className={`flex items-center justify-between px-0.5 text-xs ${
              isMine ? "text-white/90" : "text-[#9ba1a6]"
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="font-semibold tracking-wide text-[11px]">
                {isPlaying ? "0:24" : "0:14"}
              </span>
              <span className="w-1 h-1 rounded-full bg-current opacity-50 inline-block" />
              <span className="opacity-70 text-[11px]">0:42</span>
            </div>
            <span className="text-[10px] opacity-75">{time}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
