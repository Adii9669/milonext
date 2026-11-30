"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronLeft,
  ChevronDown,
  Video,
  Phone,
  MoreVertical,
  Calendar,
  Clock,
  MapPin,
  FileText,
  Link2,
  Download,
  ExternalLink,
  UserPlus,
  Trash2,
  Eye,
  X,
  Radio,
  Play,
  Pause,
  Users,
  Search,
  Loader2,
  Shield,
} from "lucide-react";
import { isJamEnabled } from "@/src/features/Jam/utils/featureFlag";
import { isGroupInvitesEnabled } from "@/src/features/Channels/utils/featureFlag";
import { AddChannelMembersModal } from "@/src/features/Connect/Components/AddChannelMembersModal";
import { Channel, type ChannelInvite } from "@/src/types/channel";
import { Friends } from "@/src/types/friends";
import { Plan } from "@/src/features/Chat/types/plans";
import { Message } from "@/src/features/Chat/types/messages";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { channelApi, friendApi, userApi } from "@/src/lib/api";
import { PlanDetailsDialog } from "./PlanDetailsDialog";
import { PlanDeleteDialog } from "./PlanDeleteDialog";
import { useJamStore } from "@/src/features/Jam/store/useJamStore";
import { EqualizerBars } from "@/src/features/Jam/ui/EqualizerBars";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/src/shared/components/ui/dropdown-menu";

export type RightPanelTab = "about" | "members" | "plans" | "files" | "links" | "media";

interface Member {
  id?: string;
  userID?: string;
  name?: string;
  username?: string;
  status?: string;
  role?: string;
  user?: { id?: string; name?: string; username?: string; status?: string };
}

interface OnechatDetailsPanelProps {
  channel: Channel | null;
  friend: Friends | null;
  members?: Member[];
  plans?: Plan[];
  messages?: Message[];
  currentUserID?: string;
  isOpen: boolean;
  onClose: () => void;
  onFriendRemoved?: () => void;
  onPlanChanged?: (plan: Plan) => void;
  onPlanDeleted?: (planId: string) => void;
  refreshToken?: number;
  requestedTab?: { tab: RightPanelTab; nonce: number };
}

export function OnechatDetailsPanel({
  channel,
  friend,
  members = [],
  plans = [],
  messages = [],
  currentUserID,
  isOpen,
  onClose,
  onFriendRemoved,
  onPlanChanged,
  onPlanDeleted,
  refreshToken = 0,
  requestedTab,
}: OnechatDetailsPanelProps) {
  const [activeTab, setActiveTab] = useState<RightPanelTab>("about");
  const [usernameSearch, setUsernameSearch] = useState("");
  const [selectedPlanForModal, setSelectedPlanForModal] = useState<Plan | null>(null);
  const [planToDelete, setPlanToDelete] = useState<Plan | null>(null);
  const [addMembersModalOpen, setAddMembersModalOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const groupInvitesEnabled = isGroupInvitesEnabled();
  const addMemberInputRef = useRef<HTMLInputElement>(null);

  const handleFocusAddMember = () => {
    setActiveTab("members");
    setTimeout(() => {
      addMemberInputRef.current?.focus();
    }, 60);
  };

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  useEffect(() => {
    if (!channel && activeTab === "members") {
      setActiveTab("about");
    }
  }, [channel, activeTab]);

  useEffect(() => {
    const updateSize = () => setIsMobile(window.innerWidth < 768);
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  const isJamFeatureEnabled = isJamEnabled();
  const currentJamStation = useJamStore((s) => s.currentStation);
  const jamPlaybackState = useJamStore((s) => s.playbackState);
  const toggleJamPlayPause = useJamStore((s) => s.togglePlayPause);
  const openJamPanel = useJamStore((s) => s.openPanel);

  const queryClient = useQueryClient();
  const canManageMembers = channel?.role === "owner" || channel?.role === "admin";
  const memberIDs = new Set(
    members.map((m) => m.userID || m.id || m.user?.id)
  );

  // Search users to add to channel
  const searchQuery = useQuery({
    queryKey: ["userSearch", usernameSearch],
    queryFn: async () => {
      const response = await userApi.searchUsers(usernameSearch.trim());
      return (response?.users ?? []) as Array<{ id: string; username: string }>;
    },
    enabled: Boolean(canManageMembers && usernameSearch.trim().length >= 2),
  });

  const addableUsers =
    searchQuery.data?.filter((res) => !memberIDs.has(res.id)) ?? [];

  const addMemberMutation = useMutation({
    mutationFn: (userID: string) => channelApi.addChannelMember(channel!.id, userID),
    onSuccess: () => {
      setUsernameSearch("");
      queryClient.invalidateQueries({ queryKey: ["channelMembers", channel?.id] });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userID: string) => channelApi.removeChannelMember(channel!.id, userID),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["channelMembers", channel?.id] });
    },
  });

  const channelInvitesQuery = useQuery<ChannelInvite[]>({
    queryKey: ["channelInvites", channel?.id],
    queryFn: async () => {
      try {
        const res = await channelApi.getChannelInvites(channel!.id);
        return Array.isArray(res) ? res : res?.invites ?? [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(groupInvitesEnabled && channel?.id && canManageMembers && isOpen),
    staleTime: 15_000,
  });

  const cancelInviteMutation = useMutation({
    mutationFn: (inviteId: string) => channelApi.cancelChannelInvite(inviteId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["channelInvites", channel?.id] });
    },
  });

  const pendingChannelInvites = (channelInvitesQuery.data ?? []).filter(
    (inv) => inv.status === "pending"
  );

  const removeFriendMutation = useMutation({
    mutationFn: (friendID: string) => friendApi.removeFriend(friendID),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["friends"] });
      onFriendRemoved?.();
    },
  });

  // Extract shared files from messages
  const sharedFiles = useMemo(() => {
    return messages.filter((m) => m.fileUrl && !isInlineImage(m.mimeType));
  }, [messages]);

  // Extract shared media from messages
  const sharedMedia = useMemo(() => {
    return messages.filter((m) => m.fileUrl && isInlineImage(m.mimeType));
  }, [messages]);

  // Extract shared links from messages
  const sharedLinks = useMemo(() => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const links: Array<{ url: string; time: string; sender: string }> = [];
    messages.forEach((m) => {
      if (m.content) {
        const matches = m.content.match(urlRegex);
        if (matches) {
          matches.forEach((url) => {
            links.push({
              url,
              time: m.createdAt,
              sender: m.sender?.name || (m.isMine ? "You" : "Contact"),
            });
          });
        }
      }
    });
    return links;
  }, [messages]);

  const displayName = channel ? channel.name : friend ? friend.name : "Conversation Details";
  const displayHandle = channel
    ? `${members.length || 1} members`
    : friend?.name
    ? `@${friend.name.toLowerCase().replace(/\s+/g, "")}`
    : "";
  const displayInitials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const tabs: Array<{ id: RightPanelTab; label: string }> = [
    { id: "about", label: "About" },
    ...(channel ? [{ id: "members" as RightPanelTab, label: "Members" }] : []),
    { id: "plans", label: "Plans" },
    { id: "files", label: "Files" },
    { id: "links", label: "Links" },
    { id: "media", label: "Media" },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          initial={isMobile ? { opacity: 0, x: "100%" } : { width: 0, opacity: 0 }}
          animate={isMobile ? { opacity: 1, x: 0 } : { width: 320, opacity: 1 }}
          exit={isMobile ? { opacity: 0, x: "100%" } : { width: 0, opacity: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="oc-right-sidebar"
          aria-label="Contact or channel context"
        >
          {/* ── Topbar: Back button on top left, Call/More/Close actions on right ───────── */}
          <div className="oc-right-topbar pt-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-2 py-1.5 -ml-1 rounded-lg text-[#F4F4F5] hover:text-white hover:bg-[#2A2A32] active:scale-95 transition-all cursor-pointer font-medium text-sm"
              title="Back"
              aria-label="Back to conversation"
            >
              <ChevronLeft size={22} className="text-[#A78BFA] shrink-0" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-1">
              {channel && canManageMembers && (
                <button
                  type="button"
                  onClick={handleFocusAddMember}
                  className="oc-btn-icon"
                  title="Add member"
                  aria-label="Add member"
                >
                  <UserPlus size={16} />
                </button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="oc-btn-icon"
                    title="Channel & call options"
                    aria-label="Channel and call options"
                  >
                    <ChevronDown size={16} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-48 bg-[#17171b] text-[#f4f4f5] border-[#25252b] shadow-2xl rounded-xl p-1.5 z-50"
                >
                  {channel && (
                    <>
                      <DropdownMenuItem
                        className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                        onClick={() => setActiveTab("members")}
                      >
                        <Users size={14} className="text-[#A78BFA]" />
                        <span>View Members ({members.length})</span>
                      </DropdownMenuItem>
                      {canManageMembers && (
                        <DropdownMenuItem
                          className="text-xs text-[#f4f4f5] focus:bg-[#202026] focus:text-white cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                          onClick={handleFocusAddMember}
                        >
                          <UserPlus size={14} className="text-[#A78BFA]" />
                          <span>Add Member</span>
                        </DropdownMenuItem>
                      )}
                    </>
                  )}
                  {friend && (
                    <DropdownMenuItem
                      className="text-xs text-red-400 focus:bg-red-500/10 focus:text-red-300 cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-2"
                      onClick={() => {
                        if (window.confirm(`Remove ${friend.name} from friends?`)) {
                          removeFriendMutation.mutate(friend.id);
                        }
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Remove Friend</span>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <button
                type="button"
                onClick={onClose}
                className="oc-btn-icon hidden md:flex"
                title="Close panel"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* ── Profile Cover Area & Overlapping Avatar ─────────────── */}
          <div className="oc-profile-cover-wrap">
            <div className="oc-profile-cover" />
            <div className="oc-profile-avatar-overlap">
              {displayInitials}
              <span
                className="oc-online-badge"
                style={{ width: "12px", height: "12px", right: "2px", bottom: "2px" }}
              />
            </div>
          </div>

          <div className="oc-profile-info">
            <h2 className="oc-profile-name-lg">{displayName}</h2>
            <div className="oc-profile-handle-lg">{displayHandle}</div>
            <p className="oc-profile-status-sub">
              {channel
                ? "Channel frequency"
                : friend?.status === "accepted"
                ? "Connected Friend"
                : "Onechat Member"}
            </p>
          </div>

          {/* ── 5 Tabs Bar ─────────────────────────────────────────── */}
          <div className="oc-tabs-bar" role="tablist">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`oc-tab-btn ${isActive ? "active" : ""}`}
                >
                  <span>{tab.label}</span>
                  {isActive && (
                    <motion.div
                      layoutId="activeTabUnderline"
                      className="oc-tab-underline"
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* ── Tab Content Container ──────────────────────────────── */}
          <div className="oc-right-content oc-scroll">
            {/* TAB: ABOUT */}
            {activeTab === "about" && (
              <div>
                <p className="text-xs text-[#a1a1aa] leading-relaxed mb-4">
                  {channel
                    ? "Active channel for team messaging, discussions, and shared plans."
                    : `Direct communication channel with ${friend?.name || "this user"}.`}
                </p>

                {/* Conversation Summary Cards */}
                <div className="oc-card-section">
                  <div className="oc-card-section-title">
                    <span>Overview</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-[#17171b] border border-[#25252b]">
                      <span className="text-[#71717a] block text-[11px]">Plans</span>
                      <span className="text-sm font-semibold text-[#f4f4f5]">{plans.length}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#17171b] border border-[#25252b]">
                      <span className="text-[#71717a] block text-[11px]">Files</span>
                      <span className="text-sm font-semibold text-[#f4f4f5]">{sharedFiles.length}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#17171b] border border-[#25252b]">
                      <span className="text-[#71717a] block text-[11px]">Links</span>
                      <span className="text-sm font-semibold text-[#f4f4f5]">{sharedLinks.length}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => channel && setActiveTab("members")}
                      className={`p-2.5 rounded-lg bg-[#17171b] border border-[#25252b] text-left transition-colors ${
                        channel ? "hover:border-[#6E53CC]/50 cursor-pointer" : "cursor-default"
                      }`}
                    >
                      <span className="text-[#71717a] block text-[11px]">{channel ? "Members" : "Status"}</span>
                      <span className="text-sm font-semibold text-[#f4f4f5] truncate">
                        {channel ? members.length || 1 : friend?.status === "accepted" ? "Active" : friend?.status || "Connected"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Now Playing Jam Section */}
                {isJamFeatureEnabled && (
                  <div className="oc-card-section">
                    <div className="oc-card-section-title">
                      <div className="flex items-center gap-1.5">
                        <Radio size={13} className="text-[#A78BFA]" />
                        <span>Background Jam</span>
                      </div>
                      <button
                        type="button"
                        onClick={openJamPanel}
                        className="oc-card-section-link"
                      >
                        {currentJamStation ? "Change" : "Browse"}
                      </button>
                    </div>

                    {currentJamStation ? (
                      <div className="p-2.5 rounded-xl bg-[#17171b] border border-[#25252b] flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-[#18181c] border border-[#25252b] flex-shrink-0 flex items-center justify-center">
                            {currentJamStation.favicon ? (
                              <img
                                src={currentJamStation.favicon}
                                alt={currentJamStation.name}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  (e.currentTarget as HTMLElement).style.display = "none";
                                }}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-[#242036] text-[#A78BFA] font-bold text-xs">
                                {currentJamStation.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            {jamPlaybackState === "playing" && (
                              <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                                <EqualizerBars isPlaying={true} />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#f4f4f5] truncate">
                              {currentJamStation.name}
                            </p>
                            <p className="text-[11px] text-[#71717a] truncate mt-0.5">
                              {(currentJamStation.tags || []).slice(0, 2).join(" • ") || "Live Radio"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={toggleJamPlayPause}
                          className="p-2 rounded-lg bg-[#242036] hover:bg-[#2d2845] text-[#A78BFA] border border-[#6E53CC]/40 transition-colors shrink-0"
                          title={jamPlaybackState === "playing" ? "Pause" : "Play"}
                        >
                          {jamPlaybackState === "playing" ? (
                            <Pause size={14} />
                          ) : (
                            <Play size={14} className="ml-0.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-[#17171b] border border-[#25252b] text-center">
                        <p className="text-xs text-[#a1a1aa] mb-2">No music playing</p>
                        <button
                          type="button"
                          onClick={openJamPanel}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#242036] text-[#A78BFA] border border-[#6E53CC]/40 hover:bg-[#2d2845] transition-colors inline-flex items-center gap-1.5"
                        >
                          <Radio size={13} />
                          <span>Tune into Radio</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Upcoming Plans Section */}
                <div className="oc-card-section">
                  <div className="oc-card-section-title">
                    <span>Upcoming Plans</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="oc-card-section-link"
                    >
                      View all
                    </button>
                  </div>

                  {plans.length === 0 ? (
                    <p className="text-xs text-[#71717a] py-2">
                      No upcoming plans in this conversation.
                    </p>
                  ) : (
                    plans.slice(0, 3).map((p) => {
                      const d = new Date(p.startAt);
                      const dateStr = d.toLocaleDateString([], {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      });
                      const timeStr = d.toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      });
                      return (
                        <div key={p.id} className="oc-sidebar-plan-card">
                          <div className="flex items-start gap-2.5">
                            <div className="oc-plan-icon-box">
                              <Calendar size={15} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <h4 className="text-xs font-semibold text-[#f4f4f5] truncate">
                                {p.title}
                              </h4>
                              <p className="text-[11px] text-[#71717a] mt-0.5">
                                {dateStr} • {timeStr}
                              </p>
                              {p.location && (
                                <p className="text-[11px] text-[#a1a1aa] flex items-center gap-1 mt-1 truncate">
                                  <MapPin size={11} className="text-[#A78BFA]" />
                                  <span>{p.location}</span>
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {currentUserID === p.creatorId && (
                                <button
                                  type="button"
                                  onClick={() => setPlanToDelete(p)}
                                  className="rounded-md p-1.5 text-[#a1a1aa] transition-colors hover:bg-red-500/10 hover:text-red-400"
                                  aria-label={`Delete plan: ${p.title}`}
                                  title="Delete plan"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedPlanForModal(p)}
                                className="rounded-md p-1.5 text-[#71717a] hover:bg-[#25252b] hover:text-[#f4f4f5]"
                                aria-label={`View plan: ${p.title}`}
                                title="View plan"
                              >
                                <MoreVertical size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Shared Files Section */}
                <div className="oc-card-section">
                  <div className="oc-card-section-title">
                    <span>Shared Files</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("files")}
                      className="oc-card-section-link"
                    >
                      View all
                    </button>
                  </div>

                  {sharedFiles.length === 0 ? (
                    <p className="text-xs text-[#71717a] py-2">
                      No files shared in this conversation yet.
                    </p>
                  ) : (
                    sharedFiles.slice(0, 3).map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center gap-2.5 p-2 rounded-lg bg-[#17171b] border border-[#25252b] mb-2"
                      >
                        <div className="w-8 h-8 rounded-lg bg-[#6E53CC]/20 text-[#A78BFA] flex items-center justify-center shrink-0">
                          <FileText size={16} />
                        </div>
                        <div className="min-w-0 flex-1 text-xs">
                          <span className="block truncate font-semibold text-[#f4f4f5]">
                            {f.fileName || "File"}
                          </span>
                          <span className="text-[10px] text-[#71717a]">
                            {formatFileSize(f.fileSize)}
                          </span>
                        </div>
                        <a
                          href={`${process.env.NEXT_PUBLIC_API_URL}${f.fileUrl}`}
                          download
                          className="p-1 text-[#A78BFA] hover:opacity-80"
                        >
                          <Download size={14} />
                        </a>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB: MEMBERS */}
            {activeTab === "members" && channel && (
              <div className="space-y-4">
                <div className="oc-card-section-title">
                  <span className="flex items-center gap-1.5">
                    <Users size={13} className="text-[#A78BFA]" />
                    <span>Channel Members ({members.length})</span>
                  </span>
                  {canManageMembers && (
                    <button
                      type="button"
                      onClick={() => setAddMembersModalOpen(true)}
                      className="oc-card-section-link inline-flex items-center gap-1"
                    >
                      <UserPlus size={12} />
                      <span>Add members</span>
                    </button>
                  )}
                </div>

                {/* Add Member Search (Owners & Admins) */}
                {canManageMembers && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 rounded-lg bg-[#17171b] border border-[#25252b] px-2.5 py-1.5 focus-within:border-[#6E53CC]">
                      <Search size={13} className="text-[#71717a] shrink-0" />
                      <input
                        ref={addMemberInputRef}
                        type="text"
                        value={usernameSearch}
                        onChange={(e) => setUsernameSearch(e.target.value)}
                        placeholder="Add member by username..."
                        className="w-full bg-transparent text-xs text-[#f4f4f5] placeholder:text-[#71717a] outline-none"
                      />
                      {searchQuery.isFetching && (
                        <Loader2 size={12} className="animate-spin text-[#A78BFA] shrink-0" />
                      )}
                    </div>

                    {usernameSearch.trim().length >= 2 && addableUsers.length > 0 && (
                      <div className="rounded-lg border border-[#25252b] bg-[#17171b] divide-y divide-[#25252b]">
                        {addableUsers.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between px-2.5 py-2 text-xs"
                          >
                            <span className="text-[#f4f4f5] font-medium truncate">
                              @{u.username}
                            </span>
                            <button
                              type="button"
                              disabled={addMemberMutation.isPending}
                              onClick={() => addMemberMutation.mutate(u.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#6E53CC] hover:bg-[#7E64E0] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <UserPlus size={11} />
                              <span>Add</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Members List */}
                {members.length === 0 ? (
                  <p className="text-xs text-[#71717a] py-4 text-center">
                    No members found in this channel.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {members.map((m, idx) => {
                      const memberId = m.userID || m.id || m.user?.id || "";
                      const memberName =
                        m.name || m.user?.name || m.username || m.user?.username || "Member";
                      const memberHandle = m.username || m.user?.username;
                      const memberRole = m.role || "member";
                      const isSelf = Boolean(currentUserID && memberId === currentUserID);
                      const canRemove =
                        canManageMembers && !isSelf && memberRole !== "owner" && Boolean(memberId);

                      return (
                        <div
                          key={memberId || idx}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#17171b] border border-[#25252b]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-[#242036] border border-[#6E53CC]/30 text-[#C4B5FD] flex items-center justify-center text-xs font-bold shrink-0">
                              {memberName.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-[#f4f4f5] truncate">
                                  {memberName}
                                  {isSelf ? " (you)" : ""}
                                </span>
                                {memberRole !== "member" && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-[#6E53CC]/20 text-[#A78BFA] border border-[#6E53CC]/30 shrink-0">
                                    <Shield size={9} />
                                    {memberRole}
                                  </span>
                                )}
                              </div>
                              {memberHandle && (
                                <p className="text-[11px] text-[#71717a] truncate">
                                  @{memberHandle}
                                </p>
                              )}
                            </div>
                          </div>

                          {canRemove && (
                            <button
                              type="button"
                              disabled={removeMemberMutation.isPending}
                              onClick={() => removeMemberMutation.mutate(memberId)}
                              title="Remove member"
                              aria-label={`Remove ${memberName}`}
                              className="p-1.5 rounded-md text-[#71717a] hover:bg-red-500/10 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pending Invites (Owners & Admins, feature-flagged) */}
                {groupInvitesEnabled && canManageMembers && pendingChannelInvites.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#25252b]">
                    <div className="oc-card-section-title">
                      <span>Pending Invites ({pendingChannelInvites.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {pendingChannelInvites.map((invite) => (
                        <div
                          key={invite.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#17171b] border border-[#25252b]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#f4f4f5] truncate">
                              {invite.inviteeName || invite.inviteePublicId || "Invited user"}
                            </p>
                            {invite.inviteePublicId && (
                              <p className="text-[10px] font-mono text-[#71717a] truncate">
                                {invite.inviteePublicId}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={cancelInviteMutation.isPending}
                            onClick={() => cancelInviteMutation.mutate(invite.id)}
                            className="px-2.5 py-1 rounded-md bg-[#24242E] hover:bg-red-500/15 text-[#a1a1aa] hover:text-red-300 border border-[#323240] text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            Cancel
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB: PLANS */}
            {activeTab === "plans" && (
              <div>
                <div className="oc-card-section-title">
                  <span>All Conversation Plans</span>
                </div>

                {plans.length === 0 ? (
                  <p className="text-xs text-[#71717a] py-4 text-center">
                    No upcoming plans in this conversation.
                  </p>
                ) : (
                  plans.map((p) => {
                    const d = new Date(p.startAt);
                    const dateStr = d.toLocaleDateString([], {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    });
                    const timeStr = d.toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    });
                    return (
                      <div key={p.id} className="oc-sidebar-plan-card">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <h4 className="text-xs font-semibold text-[#f4f4f5] truncate">
                            {p.title}
                          </h4>
                          <span className="text-[9px] font-bold uppercase text-[#A78BFA]">
                            {p.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[#a1a1aa] mt-1">
                          <Clock size={12} className="text-[#A78BFA]" />
                          <span>
                            {dateStr} • {timeStr}
                          </span>
                        </div>
                        {p.location && (
                          <div className="flex items-center gap-1.5 text-xs text-[#a1a1aa] mt-1">
                            <MapPin size={12} className="text-[#A78BFA]" />
                            <span className="truncate">{p.location}</span>
                          </div>
                        )}
                        <div className="mt-3 flex items-center justify-between">
                          {currentUserID === p.creatorId ? (
                            <button
                              type="button"
                              onClick={() => setPlanToDelete(p)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/10"
                            >
                              <Trash2 size={13} />
                              Delete plan
                            </button>
                          ) : <span />}
                          <button
                            type="button"
                            onClick={() => setSelectedPlanForModal(p)}
                            className="text-xs font-semibold text-[#A78BFA] hover:underline inline-flex items-center gap-1"
                          >
                            <Eye size={12} />
                            <span>View Plan Details</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB: FILES */}
            {activeTab === "files" && (
              <div>
                <div className="oc-card-section-title">
                  <span>Shared Files</span>
                </div>

                {sharedFiles.length === 0 ? (
                  <p className="text-xs text-[#71717a] py-4 text-center">
                    No shared files in this conversation.
                  </p>
                ) : (
                  sharedFiles.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-[#17171b] border border-[#25252b] mb-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText size={18} className="text-[#A78BFA] shrink-0" />
                        <div className="min-w-0">
                          <span className="block truncate text-xs font-medium text-[#f4f4f5]">
                            {m.fileName || "File"}
                          </span>
                          <span className="text-[10px] text-[#71717a]">
                            {formatFileSize(m.fileSize)}
                          </span>
                        </div>
                      </div>
                      <a
                        href={`${process.env.NEXT_PUBLIC_API_URL}${m.fileUrl}`}
                        download
                        className="p-1.5 text-[#A78BFA] hover:opacity-80 shrink-0"
                      >
                        <Download size={14} />
                      </a>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB: LINKS */}
            {activeTab === "links" && (
              <div>
                <div className="oc-card-section-title">
                  <span>Shared Links</span>
                </div>

                {sharedLinks.length === 0 ? (
                  <p className="text-xs text-[#71717a] py-4 text-center">
                    No links shared in this conversation.
                  </p>
                ) : (
                  sharedLinks.map((link, idx) => (
                    <a
                      key={idx}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-2.5 rounded-lg bg-[#17171b] border border-[#25252b] hover:border-[#6E53CC] transition-colors mb-2 group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Link2 size={16} className="text-[#A78BFA] shrink-0" />
                        <span className="truncate text-xs text-[#f4f4f5] group-hover:text-[#A78BFA]">
                          {link.url}
                        </span>
                      </div>
                      <ExternalLink size={13} className="text-[#71717a] shrink-0" />
                    </a>
                  ))
                )}
              </div>
            )}

            {/* TAB: MEDIA */}
            {activeTab === "media" && (
              <div>
                <div className="oc-card-section-title">
                  <span>Shared Media</span>
                </div>

                {sharedMedia.length === 0 ? (
                  <p className="text-xs text-[#71717a] py-4 text-center">
                    No shared media in this conversation.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {sharedMedia.map((m) => (
                      <a
                        key={m.id}
                        href={`${process.env.NEXT_PUBLIC_API_URL}${m.fileUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="aspect-square rounded-lg overflow-hidden border border-[#25252b] hover:border-[#6E53CC] transition-colors bg-[#17171b]"
                      >
                        <img
                          src={`${process.env.NEXT_PUBLIC_API_URL}${m.filePreviewUrl || m.fileUrl}`}
                          alt={m.fileName || "Media"}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Modal for viewing plan details from the right panel */}
          {selectedPlanForModal && (
            <PlanDetailsDialog
              plan={selectedPlanForModal}
              currentUserId={currentUserID}
              onPlanChanged={(updated) => {
                onPlanChanged?.(updated);
              }}
              onClose={() => setSelectedPlanForModal(null)}
              onPlanDeleted={(planId) => {
                onPlanDeleted?.(planId);
                setSelectedPlanForModal(null);
              }}
              refreshToken={refreshToken}
            />
          )}
          {planToDelete && (
            <PlanDeleteDialog
              plan={planToDelete}
              open
              onOpenChange={(open) => {
                if (!open) setPlanToDelete(null);
              }}
              onDeleted={(planId) => {
                onPlanDeleted?.(planId);
                setPlanToDelete(null);
              }}
            />
          )}
          {channel && (
            <AddChannelMembersModal
              open={addMembersModalOpen}
              onOpenChange={setAddMembersModalOpen}
              channelId={channel.id}
              channelName={channel.name}
              existingMemberIds={new Set(Array.from(memberIDs).filter(Boolean) as string[])}
            />
          )}
        </motion.aside>
      )}
    </AnimatePresence>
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
