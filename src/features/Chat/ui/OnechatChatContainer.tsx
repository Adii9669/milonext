"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Phone,
  Video,
  MoreVertical,
  Plus,
  Paperclip,
  Smile,
  Send,
  Check,
  Calendar,
  Vote,
  MapPin,
  File as FileIcon,
  X,
  Radio,
  Mic,
  Users,
  UserPlus,
  Info,
  FileText,
  Image as ImageIcon,
  Camera,
  Headphones,
  BarChart2,
} from "lucide-react";
import { isJamEnabled } from "@/src/features/Jam/utils/featureFlag";
import { Channel } from "@/src/types/channel";
import { Friends } from "@/src/types/friends";
import { Message } from "@/src/features/Chat/types/messages";
import { Plan, CreatePlanInput } from "@/src/features/Chat/types/plans";
import { replyPreview } from "@/src/features/Chat/utils/replyPreview";
import { useChatLogic } from "@/src/hooks/useChatLogic";
import { createChannelPlan, createDMPlan, getChannelPlans, getDMPlans } from "@/src/features/Chat/api/planApi";
import { CreatePlanModal } from "@/src/features/Chat/ui/CreatePlanModal";
import { prefetchPlanParticipants } from "@/src/features/Chat/ui/PlanParticipationPanel";
import { SidebarToggleIcon } from "@/src/shared/components/icons/SidebarIcons";
import { PlaceMessageDialog } from "@/src/features/Chat/ui/PlaceMessageDialog";
import { PlanRealtimeEvent } from "@/src/features/Chat/hooks/useWebsocket";
import { OnechatMessageList } from "./OnechatMessageList";
import { useAudioRecorder } from "@/src/features/Chat/hooks/useAudioRecorder";
import {
  GoogleMapsPreviewCard,
  parseGoogleMapsLink,
} from "@/src/features/Chat/utils/mapsLink";
import { VoiceRecorderBar } from "@/src/features/Chat/ui/VoiceRecorderBar";
import { useJamStore } from "@/src/features/Jam/store/useJamStore";
import { EqualizerBars } from "@/src/features/Jam/ui/EqualizerBars";
import { createJamMessageContent } from "@/src/features/Jam/utils/jamMessage";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/src/shared/components/ui/dropdown-menu";

interface OnechatChatContainerProps {
  channel: Channel | null;
  friend: Friends | null;
  messages: Message[];
  deletedMessageIds?: string[];
  sendMessage: (msg: import("@/src/features/Chat/api/messageApi").SendMessagePayload) => Promise<void>;
  connected: boolean;
  sendDelivered?: (messageId: string) => void;
  currentUser?: { id?: string; name?: string; username?: string } | null;
  typing?: unknown;
  getTypingUsers?: (channelId: string) => string[];
  startTyping?: () => void;
  stopTyping?: () => void;
  onBack?: () => void;
  beforeLeaveChatRef?: React.RefObject<(() => boolean) | null>;
  channelMembers?: Array<{ name?: string; username?: string; user?: { name?: string; username?: string } }>;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  onOpenMembersPanel?: () => void;
  planEvents?: PlanRealtimeEvent[];
  onPlansUpdated?: (plans: Plan[]) => void;
  onTimelineMessages?: (key: string, messages: Message[]) => void;
}

export function OnechatChatContainer({
  channel,
  friend,
  messages,
  currentUser,
  deletedMessageIds = [],
  sendMessage,
  connected,
  sendDelivered,
  getTypingUsers,
  onBack,
  beforeLeaveChatRef,
  channelMembers = [],
  sidebarCollapsed,
  onToggleSidebar,
  rightPanelOpen,
  onToggleRightPanel,
  onOpenMembersPanel,
  planEvents = [],
  onPlansUpdated,
  onTimelineMessages,
}: OnechatChatContainerProps) {
  const {
    input,
    setInput,
    editing,
    editDeleted,
    editHasChanges,
    cancelEdit,
    startEdit,
    editLatest,
    replyTarget,
    replyRemoved,
    setReply,
    findQuotedMessage,
    allMessages,
    loadingHistory,
    historyError,
    retryHistory,
    containerRef,
    endRef,
    handleSend,
    sendText,
    sendError,
    sending,
    handleUpload,
    removeMessage,
    deleteError,
    uploading,
  } = useChatLogic({
    channel,
    friend,
    currentUser,
    messages,
    deletedMessageIds,
    sendMessage,
    connected,
    sendDelivered,
  });

  useEffect(() => {
    const key = channel ? `channel:${channel.id}` : friend ? `dm:${friend.id}` : "";
    onTimelineMessages?.(key, allMessages);
  }, [channel, friend, allMessages, onTimelineMessages]);

  const requestLeaveEdit = useCallback(() => {
    if (!editing) return true;
    if (sending || (editHasChanges && !window.confirm("Discard this message edit?"))) return false;
    cancelEdit();
    return true;
  }, [editing, sending, editHasChanges, cancelEdit]);

  useEffect(() => {
    if (!beforeLeaveChatRef) return;
    beforeLeaveChatRef.current = requestLeaveEdit;
    return () => {
      if (beforeLeaveChatRef.current === requestLeaveEdit) beforeLeaveChatRef.current = null;
    };
  }, [beforeLeaveChatRef, requestLeaveEdit]);

  useEffect(() => {
    if (!editHasChanges) return;
    const confirmUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", confirmUnload);
    return () => window.removeEventListener("beforeunload", confirmUnload);
  }, [editHasChanges]);

  const typingNames = channel ? getTypingUsers?.(channel.id) ?? [] : [];
  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [placeDialogOpen, setPlaceDialogOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [planRefreshToken, setPlanRefreshToken] = useState(0);
  const [dismissedPreviewUrl, setDismissedPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const toolsContainerRef = useRef<HTMLDivElement>(null);
  const planRequestID = useRef(0);
  const processedPlanEventIDs = useRef(new Set<string>());
  const onPlansUpdatedRef = useRef(onPlansUpdated);

  const channelId = channel?.id;
  const friendId = friend?.id;

  const {
    isRecording,
    isPaused,
    recordingDuration,
    audioBlob,
    audioUrl,
    audioLevels,
    error: recorderError,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    createAudioFile,
  } = useAudioRecorder();

  useEffect(() => {
    cancelRecording();
  }, [channelId, friendId, cancelRecording]);

  const handleStartVoiceRecording = async () => {
    try {
      await startRecording();
    } catch (err) {
      console.error("Failed to start voice recording:", err);
    }
  };

  const handleSendVoiceNote = async () => {
    try {
      let blob = audioBlob;
      if (isRecording) {
        blob = await stopRecording();
      }
      const file = createAudioFile(blob);
      if (!file) {
        console.warn("No audio recording found to send");
        return;
      }

      await handleUpload(file, "Voice message");
      cancelRecording();
    } catch (err: unknown) {
      console.error("Failed to upload voice message:", err);
      const errMsg = err instanceof Error ? err.message : "Failed to send voice message";
      alert(errMsg);
    }
  };

  const composerMapsPreview = React.useMemo(
    () => parseGoogleMapsLink(input),
    [input]
  );
  const showComposerMapsPreview =
    !!composerMapsPreview && dismissedPreviewUrl !== composerMapsPreview.url;

  useEffect(() => {
    if (
      dismissedPreviewUrl &&
      (!composerMapsPreview || composerMapsPreview.url !== dismissedPreviewUrl)
    ) {
      setDismissedPreviewUrl(null);
    }
  }, [composerMapsPreview, dismissedPreviewUrl]);

  // Keep the callback in a ref so an inline parent callback cannot make
  // reloadPlans change identity and retrigger its own fetch effect.
  useEffect(() => {
    onPlansUpdatedRef.current = onPlansUpdated;
  }, [onPlansUpdated]);

  // Close the attachment menu when clicking anywhere outside or pressing Escape
  useEffect(() => {
    if (!toolsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        toolsContainerRef.current &&
        !toolsContainerRef.current.contains(event.target as Node)
      ) {
        setToolsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setToolsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [toolsOpen]);

  // Auto-resize composer textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }, [input]);

  // Load plans for the active conversation
  const reloadPlans = useCallback(async () => {
    const reqID = ++planRequestID.current;
    if (!channelId && !friendId) {
      setPlans([]);
      onPlansUpdatedRef.current?.([]);
      setPlansLoading(false);
      return;
    }
    setPlansLoading(true);
    const req = channelId ? getChannelPlans(channelId) : getDMPlans(friendId!);
    try {
      const res = await req;
      if (reqID === planRequestID.current) {
        prefetchPlanParticipants(res.map((p) => p.id));
        setPlans(res);
        onPlansUpdatedRef.current?.(res);
      }
    } catch (e) {
      // Error handled gracefully
    } finally {
      if (reqID === planRequestID.current) setPlansLoading(false);
    }
  }, [channelId, friendId]);

  // Fetch plans when conversation changes (and immediately clear old plans)
  useEffect(() => {
    setPlans([]);
    onPlansUpdatedRef.current?.([]);
    void reloadPlans();
  }, [channelId, friendId, reloadPlans]);

  // Real-time plan sync
  useEffect(() => {
    let shouldRefresh = false;
    for (const ev of planEvents) {
      if (processedPlanEventIDs.current.has(ev.data.eventId)) continue;
      processedPlanEventIDs.current.add(ev.data.eventId);
      if (processedPlanEventIDs.current.size > 500) {
        const oldest = processedPlanEventIDs.current.values().next().value;
        if (oldest) processedPlanEventIDs.current.delete(oldest);
      }
      const belongs = channelId
        ? ev.data.channelId === channelId
        : Boolean(
            friendId &&
              (ev.data.dmUserLowId === friendId || ev.data.dmUserHighId === friendId)
          );
      if (belongs) shouldRefresh = true;
    }
    if (shouldRefresh) {
      setPlanRefreshToken((v) => v + 1);
      void reloadPlans();
    }
  }, [planEvents, channelId, friendId, reloadPlans]);

  const handleCreatePlan = async (inData: CreatePlanInput) => {
    const created = channel
      ? await createChannelPlan(channel.id, inData)
      : friend
      ? await createDMPlan(friend.id, inData)
      : null;
    if (!created) throw new Error("Select a chat before creating a plan.");

    const updatedPlans = [...plans, created].sort(
      (a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)
    );
    setPlans(updatedPlans);
    onPlansUpdatedRef.current?.(updatedPlans);
  };

  const handlePlanChanged = useCallback(
    (updated: Plan) => {
      setPlans((prev) => {
        const next = prev.map((p) => (p.id === updated.id ? updated : p));
        queueMicrotask(() => {
          onPlansUpdatedRef.current?.(next);
        });
        return next;
      });
    },
    []
  );

  const handlePlanDeleted = useCallback((planId: string) => {
    setPlans((prev) => {
      const next = prev.filter((plan) => plan.id !== planId);
      queueMicrotask(() => {
        onPlansUpdatedRef.current?.(next);
      });
      return next;
    });
  }, []);

  const handleSharePlace = (place: string) => {
    void sendText(`Place: ${place}`);
  };

  const triggerFilePicker = (accept?: string, capture?: string) => {
    const inputEl = fileInputRef.current;
    if (!inputEl) return;
    inputEl.accept = accept || "";
    if (capture) {
      inputEl.setAttribute("capture", capture);
    } else {
      inputEl.removeAttribute("capture");
    }
    inputEl.click();
    setToolsOpen(false);
  };

  const isJamFeatureEnabled = isJamEnabled();
  const currentJamStation = useJamStore((s) => s.currentStation);
  const jamPlaybackState = useJamStore((s) => s.playbackState);
  const isJamPlaying = Boolean(currentJamStation && jamPlaybackState === "playing");
  const openJamPanel = useJamStore((s) => s.openPanel);

  const handleOpenJam = () => {
    openJamPanel();
  };

  const handleShareJam = () => {
    if (currentJamStation) {
      const content = createJamMessageContent(currentJamStation);
      void sendText(content);
    } else {
      openJamPanel();
    }
  };

  const displayName = channel ? `# ${channel.name}` : friend ? friend.name : "Select a conversation";
  const displayInitials = (channel?.name || friend?.name || "OC")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const hasText = Boolean(input.trim());
  const canSend = (hasText || !!editing?.fileUrl) && !uploading && !sending && (!editing || connected);

  if (!channel && !friend) {
    return (
      <div className="oc-chat-center flex flex-col h-full">
        {/* Topbar with sidebar toggle */}
        <header className="oc-chat-topbar">
          <div className="oc-chat-topbar-left">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className="hidden md:flex oc-btn-icon"
                title={sidebarCollapsed ? "Open sidebar (Ctrl+\\)" : "Close sidebar (Ctrl+\\)"}
                aria-label="Toggle sidebar"
              >
                <SidebarToggleIcon className="w-4 h-4" />
              </button>
            )}
            <span className="text-xs text-[#71717a] font-medium ml-1">No conversation selected</span>
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center text-center p-8">
          <div className="max-w-md">
            <div className="w-14 h-14 rounded-2xl bg-[var(--oc-bg-surface)] border border-[var(--oc-border)] text-[var(--oc-accent)] flex items-center justify-center text-xl font-bold mx-auto mb-3">
              #
            </div>
            <h2 className="text-lg font-bold text-[var(--oc-text-primary)]">Select a conversation</h2>
            <p className="text-sm text-[var(--oc-text-secondary)] mt-1.5 leading-relaxed">
              Choose a direct message or channel from the left sidebar to start messaging.
            </p>
            {sidebarCollapsed && onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className="mt-4 px-4 py-2 rounded-lg bg-[var(--oc-bg-subtle-accent)] text-[var(--oc-accent)] hover:bg-[var(--oc-bg-hover)] text-xs font-semibold border border-[var(--oc-accent)]/40 inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <SidebarToggleIcon className="w-4 h-4" />
                <span>Open Conversations</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="oc-chat-center">
      {/* ── Mobile Topbar / Chat Header (Divriots Mobile Stack Style) ─ */}
      <header className="md:hidden fixed top-0 inset-x-0 z-50 bg-[#121316]/95 backdrop-blur-xl border-b border-[#22242a] pt-safe shadow-[0_2px_12px_rgba(0,0,0,0.4)]">
        <div className="h-16 px-2 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Go back"
                className="w-10 h-10 flex items-center justify-center rounded-full text-[#A78BFA] hover:bg-[#1e2025] transition-colors flex-shrink-0 active:scale-95"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleRightPanel}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
            >
              <div className="relative flex-shrink-0">
                <div className="w-10 h-10 rounded-full bg-[#1e2025] border border-[#22242a] flex items-center justify-center overflow-hidden text-[#A78BFA] font-semibold text-sm">
                  {displayInitials}
                </div>
                {!channel && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#41e575] rounded-full ring-2 ring-[#121316]" />
                )}
              </div>

              <div className="flex flex-col min-w-0 flex-1 justify-center">
                <h1 className="text-[17px] font-semibold text-[#f0f2f5] truncate leading-tight">
                  {displayName}
                </h1>
                <p className="text-[11px] text-[#41e575] flex items-center gap-1 leading-none mt-0.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#41e575] inline-block animate-pulse" />
                  {channel ? `${channelMembers.length || 1} members` : "Online"}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-0.5 flex-shrink-0">
            {channel && (
              <button
                type="button"
                onClick={onOpenMembersPanel}
                aria-label={`View members (${channelMembers.length || 1})`}
                title={`Members (${channelMembers.length || 1})`}
                className="w-10 h-10 flex items-center justify-center rounded-full text-[#9ba1a6] hover:text-[#f0f2f5] hover:bg-[#1e2025] transition-colors active:scale-95"
              >
                <Users size={19} />
              </button>
            )}

            <button
              type="button"
              aria-label="Start video call"
              onClick={() => alert("Video calls are scheduled to roll out in the upcoming update.")}
              className="w-10 h-10 flex items-center justify-center rounded-full text-[#A78BFA] hover:bg-[#1e2025] transition-colors active:scale-95"
            >
              <Video size={20} />
            </button>

            <button
              type="button"
              aria-label="Start audio call"
              onClick={() => alert("Voice calls are scheduled to roll out in the upcoming update.")}
              className="w-10 h-10 flex items-center justify-center rounded-full text-[#A78BFA] hover:bg-[#1e2025] transition-colors active:scale-95"
            >
              <Phone size={19} />
            </button>

            {isJamFeatureEnabled && (
              <button
                type="button"
                onClick={handleOpenJam}
                aria-label="Onechat Jam"
                title={
                  isJamPlaying
                    ? `Playing: ${currentJamStation?.name}`
                    : "Onechat Jam"
                }
                className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-[#1e2025] transition-colors active:scale-95 ${
                  isJamPlaying ? "text-[#A78BFA]" : "text-[#9ba1a6]"
                }`}
              >
                {isJamPlaying ? (
                  <EqualizerBars isPlaying={true} barColor="bg-[#A78BFA]" />
                ) : (
                  <Radio size={19} />
                )}
              </button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="More options"
                  className="w-10 h-10 flex items-center justify-center rounded-full text-[#9ba1a6] hover:bg-[#1e2025] transition-colors active:scale-95"
                >
                  <MoreVertical size={20} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-52 bg-[#17171b] text-[#f4f4f5] border-[#25252b] shadow-2xl rounded-xl p-1.5 z-50"
              >
                <DropdownMenuItem
                  className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                  onClick={onToggleRightPanel}
                >
                  <Info size={14} className="text-[#A78BFA]" />
                  <span>{rightPanelOpen ? "Hide Details" : "View Details"}</span>
                </DropdownMenuItem>
                {channel && onOpenMembersPanel && (
                  <DropdownMenuItem
                    className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                    onClick={onOpenMembersPanel}
                  >
                    <UserPlus size={14} className="text-[#A78BFA]" />
                    <span>Add Member</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                  onClick={() => setPlanDialogOpen(true)}
                >
                  <Calendar size={14} className="text-[#A78BFA]" />
                  <span>Create a Plan</span>
                </DropdownMenuItem>
                {isJamFeatureEnabled && (
                  <>
                    <DropdownMenuItem
                      className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                      onClick={handleOpenJam}
                    >
                      <Radio size={14} className="text-[#A78BFA]" />
                      <span>Browse Jam Stations</span>
                    </DropdownMenuItem>
                    {currentJamStation && (
                      <DropdownMenuItem
                        className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                        onClick={handleShareJam}
                      >
                        <Radio size={14} className="text-[#A78BFA]" />
                        <span>Share Jam in Chat</span>
                      </DropdownMenuItem>
                    )}
                  </>
                )}
                <DropdownMenuSeparator className="bg-[#25252b] my-1" />
                <DropdownMenuItem
                  className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                  onClick={() => setPlaceDialogOpen(true)}
                >
                  <MapPin size={14} className="text-[#A78BFA]" />
                  <span>Share Place Coordinates</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* ── Desktop Topbar / Chat Header ─────────────────────────── */}
      <header className="hidden md:flex oc-chat-topbar">
        <div className="oc-chat-topbar-left">
          {/* Desktop Toggle Conversation Sidebar */}
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="hidden md:flex oc-btn-icon"
              title={sidebarCollapsed ? "Expand sidebar (Ctrl+\\)" : "Collapse sidebar (Ctrl+\\)"}
              aria-label="Toggle sidebar"
            >
              <SidebarToggleIcon className="w-4 h-4" />
            </button>
          )}

          {/* Avatar & User/Channel Info (Clicking toggles right side panel) */}
          <button
            type="button"
            onClick={onToggleRightPanel}
            className="flex items-center gap-3 text-left p-1 -ml-1 rounded-lg hover:bg-[var(--oc-bg-hover)] transition-colors cursor-pointer group focus:outline-none"
            title={rightPanelOpen ? "Close details panel" : "View profile and details"}
            aria-label={rightPanelOpen ? "Close details panel" : "Open details panel"}
          >
            {/* Avatar with Online indicator */}
            <div className="oc-avatar-wrap">
              <div
                className={`oc-avatar ${channel ? "oc-avatar-channel" : ""}`}
                style={{ width: "38px", height: "38px" }}
              >
                {displayInitials}
              </div>
              {!channel && <span className="oc-online-badge" />}
            </div>

            {/* Name & Status */}
            <div className="min-w-0">
              <h1 className="oc-topbar-title group-hover:text-[var(--oc-accent)] transition-colors">
                {displayName}
              </h1>
              <div className="oc-topbar-status">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" />
                <span>{channel ? `${channelMembers.length || 1} members` : "Online"}</span>
              </div>
            </div>
          </button>
        </div>

        {/* Right Action Icons (Members, Search, Phone, Video, Jam, More) */}
        <div className="oc-chat-topbar-actions">
          {channel && (
            <button
              type="button"
              onClick={onOpenMembersPanel}
              className="oc-btn-icon"
              title={`View channel members (${channelMembers.length || 1})`}
              aria-label={`View channel members (${channelMembers.length || 1})`}
            >
              <Users size={18} />
            </button>
          )}

          <button
            type="button"
            className="oc-btn-icon"
            title="Search in conversation"
            aria-label="Search"
          >
            <Search size={18} />
          </button>

          <button
            type="button"
            className="oc-btn-icon"
            title="Voice call"
            aria-label="Voice call"
            onClick={() => alert("Voice calls are scheduled to roll out in the upcoming update.")}
          >
            <Phone size={18} />
          </button>

          <button
            type="button"
            className="oc-btn-icon"
            title="Video call"
            aria-label="Video call"
            onClick={() => alert("Video calls are scheduled to roll out in the upcoming update.")}
          >
            <Video size={18} />
          </button>

          {isJamFeatureEnabled && (
            <button
              type="button"
              onClick={handleOpenJam}
              className={`oc-btn-icon ${isJamPlaying ? "text-[#A78BFA]" : ""}`}
              title={
                isJamPlaying
                  ? `Playing: ${currentJamStation?.name} (Click to open Jam)`
                  : "Onechat Jam (Background Radio & Music)"
              }
              aria-label="Onechat Jam"
            >
              {isJamPlaying ? (
                <EqualizerBars isPlaying={true} barColor="bg-[#A78BFA]" />
              ) : (
                <Radio size={18} />
              )}
            </button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="oc-btn-icon"
                title="More conversation options"
                aria-label="More options"
              >
                <MoreVertical size={18} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-52 bg-[#17171b] text-[#f4f4f5] border-[#25252b] shadow-2xl rounded-xl p-1.5 z-50"
            >
              <DropdownMenuItem
                className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                onClick={onToggleRightPanel}
              >
                <Info size={14} className="text-[#A78BFA]" />
                <span>{rightPanelOpen ? "Hide Details" : "View Details"}</span>
              </DropdownMenuItem>
              {channel && onOpenMembersPanel && (
                <DropdownMenuItem
                  className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                  onClick={onOpenMembersPanel}
                >
                  <UserPlus size={14} className="text-[#A78BFA]" />
                  <span>Add Member</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                onClick={() => setPlanDialogOpen(true)}
              >
                <Calendar size={14} className="text-[#A78BFA]" />
                <span>Create a Plan</span>
              </DropdownMenuItem>
              {isJamFeatureEnabled && (
                <>
                  <DropdownMenuItem
                    className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                    onClick={handleOpenJam}
                  >
                    <Radio size={14} className="text-[#A78BFA]" />
                    <span>Browse Jam Stations</span>
                  </DropdownMenuItem>
                  {currentJamStation && (
                    <DropdownMenuItem
                      className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                      onClick={handleShareJam}
                    >
                      <Radio size={14} className="text-[#A78BFA]" />
                      <span>Share Jam in Chat</span>
                    </DropdownMenuItem>
                  )}
                </>
              )}
              <DropdownMenuSeparator className="bg-[#25252b] my-1" />
              <DropdownMenuItem
                className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                onClick={() => setPlaceDialogOpen(true)}
              >
                <MapPin size={14} className="text-[#A78BFA]" />
                <span>Share Place Coordinates</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* ── Message History & Plan Timeline ─────────────────────── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={channelId || friendId}
          initial={{ opacity: 0.94 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          className="flex-1 flex flex-col min-h-0 relative pt-16 md:pt-0 pb-20 md:pb-0"
        >
          {deleteError && (
            <div className="px-6 py-2 bg-red-500/10 border-b border-red-500/20 text-xs text-red-400">
              {deleteError}
            </div>
          )}
          {sendError && (
            <div className="px-6 py-2 text-xs text-red-400" role="alert">{sendError}</div>
          )}

          <OnechatMessageList
            messages={allMessages}
            plans={plans}
            loading={loadingHistory || plansLoading}
            historyError={historyError}
            onRetryHistory={retryHistory}
            containerRef={containerRef}
            endRef={endRef}
            isChannel={Boolean(channel)}
            typingNames={typingNames}
            seenCount={channel ? Math.max(channelMembers.length - 1, 0) : 0}
            currentUserId={currentUser?.id}
            onReply={(message) => {
              setReply(message);
              textareaRef.current?.focus();
            }}
            onEdit={(message) => {
              if (isRecording || audioUrl) return;
              setToolsOpen(false);
              startEdit(message);
              textareaRef.current?.focus();
            }}
            findQuotedMessage={findQuotedMessage}
            deletedMessageIds={deletedMessageIds}
            onDeleteMessage={async (msg, scope) => {
              if (
                scope === "everyone" &&
                !window.confirm("Delete this message for everyone?")
              )
                return;
              try {
                await removeMessage(msg.id, scope);
              } catch (e) {
                // error handled by hook
              }
            }}
            onPlanChanged={handlePlanChanged}
            onPlanDeleted={handlePlanDeleted}
            refreshToken={planRefreshToken}
          />
        </motion.div>
      </AnimatePresence>

      {/* ── Fixed Message Composer (Divriots Mobile Stack Style) ──── */}
      <div
        ref={toolsContainerRef}
        className="fixed inset-x-0 bottom-0 z-50 bg-[#292929] px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:relative md:bg-transparent md:p-3"
      >
        {/* Vertical Attachment & Action Menu (WhatsApp-style) */}
        <AnimatePresence>
          {toolsOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              role="menu"
              aria-label="Composer attachments and actions"
              className="absolute bottom-full left-2 sm:left-3 mb-2 z-50 w-56 rounded-2xl bg-[#1E1E24] border border-[#2E2E38] shadow-2xl shadow-black/60 p-1.5 flex flex-col gap-0.5"
            >
                {[
                  {
                    label: "Document",
                    icon: FileText,
                    color: "text-[#8B5CF6]",
                    onClick: () =>
                      triggerFilePicker(".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"),
                  },
                  {
                    label: "Photos & videos",
                    icon: ImageIcon,
                    color: "text-[#3B82F6]",
                    onClick: () => triggerFilePicker("image/*,video/*"),
                  },
                  {
                    label: "Camera",
                    icon: Camera,
                    color: "text-[#EC4899]",
                    onClick: () => triggerFilePicker("image/*,video/*", "environment"),
                  },
                  {
                    label: "Audio",
                    icon: Headphones,
                    color: "text-[#F97316]",
                    onClick: () => triggerFilePicker("audio/*"),
                  },
                  {
                    label: "Location",
                    icon: MapPin,
                    color: "text-[#10B981]",
                    onClick: () => {
                      setPlaceDialogOpen(true);
                      setToolsOpen(false);
                    },
                  },
                  {
                    label: "Poll",
                    icon: BarChart2,
                    color: "text-[#F59E0B]",
                    onClick: () => {
                      setInput("Poll: ");
                      setToolsOpen(false);
                      setTimeout(() => textareaRef.current?.focus(), 40);
                    },
                  },
                  {
                    label: "Event / Plan",
                    icon: Calendar,
                    color: "text-[#F43F5E]",
                    onClick: () => {
                      setPlanDialogOpen(true);
                      setToolsOpen(false);
                    },
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      onClick={item.onClick}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#F4F4F5] hover:bg-[#2A2A34] active:scale-[0.99] transition-colors text-left cursor-pointer"
                    >
                      <Icon size={18} className={`${item.color} shrink-0`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 50 * 1024 * 1024) {
              alert("File size exceeds 50MB limit.");
              return;
            }
            try {
              await handleUpload(f);
            } catch (err: any) {
              alert(err?.message || "File upload failed.");
            }
          }}
        />

        {/* Recorder Error Banner */}
        {recorderError && (
          <div className="mb-2 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center justify-between">
            <span>{recorderError}</span>
          </div>
        )}

        {/* Link Preview Bar (Google Maps) */}
        {showComposerMapsPreview && composerMapsPreview && (
          <GoogleMapsPreviewCard
            parsed={composerMapsPreview}
            variant="composer"
            onDismiss={() => setDismissedPreviewUrl(composerMapsPreview.url)}
          />
        )}

        {editing && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border-l-2 border-[#A78BFA] bg-[#191a1e] px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#A78BFA]">Edit message</div>
              <div className="truncate text-xs text-[#d4d4d8]">{editing.content || "Caption"}</div>
            </div>
            {!hasText && !editing.fileUrl && (
              <button
                type="button"
                className="text-xs text-red-300"
                disabled={sending}
                onClick={() => {
                  if (!window.confirm("Delete this message for everyone?")) return;
                  void removeMessage(editing.id, "everyone").then(cancelEdit).catch(() => {});
                }}
              >Delete message</button>
            )}
            <button type="button" aria-label="Cancel edit" className="oc-btn-icon" disabled={sending} onClick={requestLeaveEdit}>
              <X size={17} />
            </button>
          </div>
        )}
        {editDeleted && (
          <div role="status" className="mb-2 flex items-center justify-between px-3 text-xs">
            <span>The message you were editing was deleted.</span>
            <button type="button" aria-label="Dismiss edit notice" className="oc-btn-icon" onClick={cancelEdit}>
              <X size={17} />
            </button>
          </div>
        )}
        {replyTarget && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border-l-2 border-[#A78BFA] bg-[#191a1e] px-3 py-2">
            {replyTarget.mimeType?.startsWith("image/") && replyTarget.filePreviewUrl && (
              <img
                src={`${process.env.NEXT_PUBLIC_API_URL}${replyTarget.filePreviewUrl}`}
                alt=""
                className="size-9 rounded-md object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#A78BFA]">
                Replying to {replyTarget.isMine ? "You" : replyTarget.sender?.name || friend?.name || "member"}
              </div>
              <div className="truncate text-xs text-[#d4d4d8]">{replyPreview(replyTarget)}</div>
            </div>
            <button type="button" aria-label="Cancel reply" className="oc-btn-icon" onClick={() => setReply()}>
              <X size={17} />
            </button>
          </div>
        )}
        {replyRemoved && (
          <div role="status" className="mb-2 flex items-center justify-between px-3 text-xs">
            <span>Original message was removed. Your draft is still here.</span>
            <button type="button" aria-label="Dismiss reply notice" className="oc-btn-icon" onClick={() => setReply()}>
              <X size={17} />
            </button>
          </div>
        )}
        <form
          className="flex min-h-13 w-full items-center gap-1 rounded-xl border border-[#333338] bg-[#191a1e] px-1.5 py-0.5 transition-colors focus-within:border-[#A78BFA]"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) handleSend();
          }}
        >
          {/* Plus tool button */}
          <button
            type="button"
            onClick={() => setToolsOpen(!toolsOpen)}
            disabled={!!editing}
            className="w-10 h-10 rounded-lg text-[#9ba1a6] hover:bg-[#25262b] flex items-center justify-center shrink-0 transition-colors active:scale-95 cursor-pointer"
            title="Add tools / attachment"
            aria-label={toolsOpen ? "Close composer actions" : "Composer actions"}
            aria-expanded={toolsOpen}
          >
            {toolsOpen ? <X size={20} /> : <Plus size={22} />}
          </button>

          <div
            className={`min-w-0 flex-1 items-center gap-1 ${
              isRecording || !!audioUrl
                ? "hidden sm:flex opacity-60 pointer-events-none"
                : "flex"
            }`}
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && editing) {
                  e.preventDefault();
                  requestLeaveEdit();
                } else if (e.key === "ArrowUp" && !input && !editing && editLatest()) {
                  e.preventDefault();
                } else if (e.key === "Escape" && replyTarget) {
                  e.preventDefault();
                  setReply();
                } else if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (canSend) handleSend();
                }
              }}
              aria-label="Message"
              placeholder={isRecording || !!audioUrl
                ? "Recording audio message…"
                : channel ? `Message #${channel.name}` : friend ? `Message @${friend.name}` : "Type a message…"}
              disabled={(!connected && !editing) || (!!editing && sending) || uploading || isRecording || !!audioUrl}
              className="min-w-0 flex-1 resize-none border-0 bg-transparent p-0 text-sm leading-snug text-[#f0f2f5] outline-none placeholder:text-[#9ba1a6] focus:ring-0 max-h-24"
            />

            {/* Upload file button */}
            <button
              type="button"
              onClick={() => triggerFilePicker()}
              disabled={!connected || uploading || !!editing}
              className="w-8 h-8 flex items-center justify-center rounded-md text-[#9ba1a6] hover:text-[#f0f2f5] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
              title="Upload file"
              aria-label="Upload file"
            >
              <Paperclip size={18} />
            </button>

            {/* Emoji button */}
            <button
              type="button"
              onClick={() => setInput((prev) => prev + " 😊")}
              className="w-8 h-8 flex items-center justify-center rounded-md text-[#9ba1a6] hover:text-[#f0f2f5] transition-colors shrink-0 cursor-pointer"
              title="Insert stickers or emoji"
              aria-label="Insert stickers or emoji"
            >
              <Smile size={19} />
            </button>
          </div>

          {/* Right Action: Voice Recorder Pill if recording/reviewing, otherwise Mic or Send button */}
          {isRecording || !!audioUrl ? (
            <VoiceRecorderBar
              isRecording={isRecording}
              isPaused={isPaused}
              recordingDuration={recordingDuration}
              audioLevels={audioLevels}
              audioUrl={audioUrl}
              onPause={pauseRecording}
              onResume={resumeRecording}
              onCancel={cancelRecording}
              onSend={handleSendVoiceNote}
              onStopToPreview={stopRecording}
              isUploading={uploading}
            />
          ) : (
            <button
              type={hasText || editing ? "submit" : "button"}
              disabled={editing ? !canSend : uploading || sending || (!hasText && !connected)}
              onClick={(e) => {
                if (!hasText && !editing) {
                  e.preventDefault();
                  handleStartVoiceRecording();
                }
              }}
              className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#A78BFA] transition-colors hover:bg-[#25262b] disabled:cursor-default disabled:opacity-50"
              title={editing ? "Save edit" : hasText ? "Send message (Enter)" : "Record voice message"}
              aria-label={editing ? "Save edit" : sending ? "Sending message" : hasText ? "Send message" : "Record voice message"}
            >
              {editing ? <Check size={18} /> : hasText ? <Send size={18} /> : <Mic size={20} />}
            </button>
          )}
        </form>
      </div>

      {/* Create Plan Modal */}
      <CreatePlanModal
        isOpen={planDialogOpen}
        onClose={() => setPlanDialogOpen(false)}
        onCreatePlan={handleCreatePlan}
        conversationName={displayName}
        isChannel={Boolean(channel)}
      />

      {/* Place Message Modal */}
      <PlaceMessageDialog
        open={placeDialogOpen}
        onOpenChange={setPlaceDialogOpen}
        onSubmit={handleSharePlace}
      />
    </div>
  );
}
