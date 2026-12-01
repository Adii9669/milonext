"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, CalendarDays, Compass, Radio } from "lucide-react";
import * as channelApi from "@/src/lib/channel/api";
import { isGroupInvitesEnabled } from "@/src/features/Channels/utils/featureFlag";
import { ChannelInvitesInbox } from "./ChannelInvitesInbox";
import type { ChannelInvite } from "@/src/types/channel";
import { App } from "@capacitor/app";
import { useProtectedRoute } from "@/src/hooks/useProtectedRoute";
import { useConnectPage } from "@/src/features/Connect/hooks/useConnectPage";
import { ConnectLoading } from "./Loading";
import { SidebarIconRail } from "./SidebarIconRail";
import { ConversationList } from "./ConversationList";
import type { Message } from "@/src/features/Chat/types/messages";
import { isMessageActionsEnabled } from "@/src/features/Chat/utils/featureFlag";
import { OnechatChatContainer } from "@/src/features/Chat/ui/OnechatChatContainer";
import { OnechatDetailsPanel, type RightPanelTab } from "@/src/features/Chat/ui/OnechatDetailsPanel";
import EmptyState from "./EmptyState";
import { Plan } from "@/src/features/Chat/types/plans";
import { PlansCalendarPage } from "@/src/features/Chat/ui/PlansCalendarPage";
import { type NavTab } from "./SidebarIconRail";
import { useJamStore } from "@/src/features/Jam/store/useJamStore";
import { EqualizerBars } from "@/src/features/Jam/ui/EqualizerBars";
import { isJamEnabled } from "@/src/features/Jam/utils/featureFlag";
import { hapticsLight } from "@/src/shared/hooks/useHaptics";

function isMobileViewport() {
  return typeof window !== "undefined" && window.innerWidth < 768;
}

export function ConnectLayout() {
  useProtectedRoute("/");

  // Independent panel states
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [rightPanelTabRequest, setRightPanelTabRequest] = useState<
    { tab: RightPanelTab; nonce: number } | undefined
  >(undefined);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const beforeLeaveChatRef = useRef<(() => boolean) | null>(null);
  const [currentPlans, setCurrentPlans] = useState<Plan[]>([]);
  const [activeWorkspaceNav, setActiveWorkspaceNav] = useState<NavTab>("chats");

  const [timeline, setTimeline] = useState<{ key: string; messages: Message[] }>({ key: "", messages: [] });
  const storeTimeline = useCallback((key: string, messages: Message[]) => {
    setTimeline((current) => current.key === key && current.messages === messages ? current : { key, messages });
  }, []);

  const queryClient = useQueryClient();
  const groupInvitesEnabled = isGroupInvitesEnabled();
  const isJamFeatureEnabled = isJamEnabled();
  const isJamOpen = useJamStore((s) => s.isPanelOpen);
  const currentJamStation = useJamStore((s) => s.currentStation);
  const jamPlaybackState = useJamStore((s) => s.playbackState);
  const isJamPlaying = Boolean(currentJamStation && jamPlaybackState === "playing");
  const toggleJamPanel = useJamStore((s) => s.togglePanel);

  // Stable callback with structural comparison to prevent re-render cascades
  const handlePlansUpdated = useCallback((plans: Plan[]) => {
    setCurrentPlans((prev) => {
      if (
        prev.length === plans.length &&
        prev.every(
          (p, i) =>
            p.id === plans[i]?.id &&
            p.status === plans[i]?.status &&
            p.updatedAt === plans[i]?.updatedAt
        )
      ) {
        return prev;
      }
      return plans;
    });
  }, []);

  const {
    user,
    authLoading,
    realtime,
    queries,
    selection,
    isEmptyState,
  } = useConnectPage();

  const myInvitesQuery = useQuery<ChannelInvite[]>({
    queryKey: ["myChannelInvites"],
    queryFn: async () => {
      try {
        const res = await channelApi.getMyInvites();
        return Array.isArray(res) ? res : res?.invites ?? [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(groupInvitesEnabled && user),
    staleTime: 30_000,
  });

  const pendingInviteCount = (myInvitesQuery.data ?? []).filter(
    (inv) => inv.status === "pending"
  ).length;

  const lastInviteEvent = useRef<(typeof realtime.inviteEvents)[number] | null>(null);
  useEffect(() => {
    const events = realtime.inviteEvents;
    if (!groupInvitesEnabled || !events?.length) return;
    const lastIndex = lastInviteEvent.current ? events.indexOf(lastInviteEvent.current) : -1;
    const next = events.slice(lastIndex + 1);
    if (!next.length) return;
    lastInviteEvent.current = next[next.length - 1];

    const channels = new Set<string>();
    let reloadInbox = false;
    let reloadChannels = false;
    for (const event of next) {
      const id = event.data?.channelId || event.data?.groupId;
      if (id) {
        channels.add(id);
        if (event.event === "group.member_added" || event.event === "channel.member_added") {
          realtime.joinChannel(id);
        }
      }
      reloadInbox ||= event.event !== "group.member_added" && event.event !== "channel.member_added";
      reloadChannels ||= event.event === "group_invites.changed" ||
        event.event === "group.member_added" || event.event === "channel.member_added";
    }
    if (reloadInbox) void queryClient.invalidateQueries({ queryKey: ["myChannelInvites"] });
    if (reloadChannels) void queryClient.invalidateQueries({ queryKey: ["channels"] });
    for (const id of channels) {
      void queryClient.invalidateQueries({ queryKey: ["channelInvites", id] });
      if (reloadChannels) void queryClient.invalidateQueries({ queryKey: ["channelMembers", id] });
    }
  }, [groupInvitesEnabled, realtime, queryClient]);

  useEffect(() => {
    if (groupInvitesEnabled && realtime.connected) {
      void queryClient.invalidateQueries({ queryKey: ["myChannelInvites"] });
      void queryClient.invalidateQueries({ queryKey: ["channelInvites"] });
      void queryClient.invalidateQueries({ queryKey: ["channels"] });
    }
  }, [groupInvitesEnabled, realtime.connected, queryClient]);

  // Clear current plans immediately when conversation switches so old plans never bleed through
  useEffect(() => {
    setCurrentPlans([]);
  }, [selection.selectedChannel?.id, selection.selectedFriend?.id]);

  // On phones, the details panel should start closed (it overlays the chat)
  useEffect(() => {
    if (isMobileViewport()) {
      setRightPanelOpen(false);
    }
  }, []);

  // Global Ctrl + \ shortcut to toggle sidebar collapse
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Android hardware back button: navigate back within the app instead of exiting.
  useEffect(() => {
    let subscription: { remove: () => void } | null = null;
    App.addListener("backButton", () => {
      if (mobileChatOpen) {
        if (beforeLeaveChatRef.current?.() !== false) setMobileChatOpen(false);
        return;
      }
      if (rightPanelOpen) {
        setRightPanelOpen(false);
        return;
      }
      if (sidebarCollapsed) {
        setSidebarCollapsed(false);
        return;
      }
      // Otherwise let the system handle it (exit app).
    }).then((handle) => {
      subscription = handle;
    });
    return () => {
      subscription?.remove();
    };
  }, [mobileChatOpen, rightPanelOpen, sidebarCollapsed]);

  if (authLoading) {
    return <ConnectLoading text="Loading Onechat…" />;
  }

  if (!user) {
    return <ConnectLoading text="Unauthorized" />;
  }

  const conversationKey = selection.selectedChannel
    ? `channel:${selection.selectedChannel.id}`
    : selection.selectedFriend ? `dm:${selection.selectedFriend.id}` : "";
  const messageActionsEnabled = isMessageActionsEnabled();
  const hasActiveConversation = Boolean(
    selection.selectedChannel || selection.selectedFriend
  );

  const handleSelectChannel = (channel: Parameters<
    typeof selection.handleSelectChannel
  >[0]) => {
    if (selection.selectedChannel?.id !== channel.id && beforeLeaveChatRef.current?.() === false) return;
    selection.handleSelectChannel(channel);
    setActiveWorkspaceNav("chats");
    setMobileChatOpen(true);
    if (isMobileViewport()) setRightPanelOpen(false);
  };

  const handleSelectFriend = (friend: Parameters<
    typeof selection.handleSelectFriend
  >[0]) => {
    if (selection.selectedFriend?.id !== friend.id && beforeLeaveChatRef.current?.() === false) return;
    selection.handleSelectFriend(friend);
    setActiveWorkspaceNav("chats");
    setMobileChatOpen(true);
    if (isMobileViewport()) setRightPanelOpen(false);
  };

  const handleNavigate = (tab: NavTab) => {
    if (tab !== activeWorkspaceNav && beforeLeaveChatRef.current?.() === false) return;
    setActiveWorkspaceNav(tab);
    // On mobile the chat/calendar pane replaces the list for these tabs.
    setMobileChatOpen(tab === "plans");
  };

  const handleCreateChannel = async (name: string, memberIds: string[] = []) => {
    const res: any = await queries.createChannel(name);
    const newChannel = res?.channel || (res?.id ? res : null);
    if (newChannel?.id) {
      if (memberIds.length > 0) {
        await Promise.allSettled(
          memberIds.map((uid) => channelApi.addChannelMember(newChannel.id, uid))
        );
        queryClient.invalidateQueries({ queryKey: ["channelMembers", newChannel.id] });
      }
      handleSelectChannel(newChannel);
    }
  };

  return (
    <div className="oc-app-shell">
      {/* ── Two-level sidebar: icon rail + conversation list ───────── */}
      <div
        className={`oc-sidebars ${mobileChatOpen ? "oc-sidebars--chat-open" : ""}`}
      >
        <SidebarIconRail
          messages={realtime.messages}
          incomingRequestCount={queries.incomingRequests.length}
          pendingInviteCount={pendingInviteCount}
          user={user}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
          activeNav={activeWorkspaceNav}
          onNavigate={handleNavigate}
        />

        <ConversationList
          channels={queries.channels}
          friends={queries.friendsToShow}
          messages={realtime.messages}
          loading={queries.channelsLoading}
          friendsLoading={queries.friendsLoading}
          selectedChannel={selection.selectedChannel}
          selectedFriend={selection.selectedFriend}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onSelectChannel={handleSelectChannel}
          onSelectFriend={handleSelectFriend}
          onCreateChannel={handleCreateChannel}
          incomingRequestCount={queries.incomingRequests.length}
          user={user}
          activeNav={activeWorkspaceNav}
          onNavigate={handleNavigate}
          getTypingUsers={realtime.getTypingUsers}
        />
      </div>

      {/* ── Mobile Bottom Navigation Bar (always visible on mobile) ─ */}
      <nav
        className="fixed bottom-0 inset-x-0 z-50 bg-[#0e0e10]/95 backdrop-blur-xl border-t border-[#22242a]/70 shadow-[0_-1px_12px_rgba(0,0,0,0.35)] md:hidden"
        data-active-classes="text-primary"
        style={{ paddingBottom: `env(safe-area-inset-bottom)` }}
      >
          <div className="flex justify-around items-center h-14 px-2">
            <button
              type="button"
              onClick={() => {
                hapticsLight();
                handleNavigate("chats");
              }}
              className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[44px] transition-colors ${
                activeWorkspaceNav === "chats"
                  ? "text-[#A78BFA]"
                  : "text-[#9ba1a6] hover:text-[#f0f2f5]"
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  activeWorkspaceNav === "chats"
                    ? "bg-[#6E53CC]/25 text-[#A78BFA] font-bold"
                    : "bg-[#1e2025] text-[#9ba1a6]"
                }`}
              >
                <MessageSquare size={18} />
              </div>
              <span
                className={`text-[11px] mt-0.5 ${
                  activeWorkspaceNav === "chats"
                    ? "font-semibold text-[#A78BFA]"
                    : "font-medium"
                }`}
              >
                Chat
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                hapticsLight();
                handleNavigate("plans");
              }}
              className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[44px] transition-colors ${
                activeWorkspaceNav === "plans"
                  ? "text-[#A78BFA]"
                  : "text-[#9ba1a6] hover:text-[#f0f2f5]"
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  activeWorkspaceNav === "plans"
                    ? "bg-[#6E53CC]/25 text-[#A78BFA] font-bold"
                    : "bg-[#1e2025] text-[#9ba1a6]"
                }`}
              >
                <CalendarDays size={18} />
              </div>
              <span
                className={`text-[11px] mt-0.5 ${
                  activeWorkspaceNav === "plans"
                    ? "font-semibold text-[#A78BFA]"
                    : "font-medium"
                }`}
              >
                Plan
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                hapticsLight();
                handleNavigate("explore");
              }}
              className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[44px] transition-colors ${
                activeWorkspaceNav === "explore"
                  ? "text-[#A78BFA]"
                  : "text-[#9ba1a6] hover:text-[#f0f2f5]"
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  activeWorkspaceNav === "explore"
                    ? "bg-[#6E53CC]/25 text-[#A78BFA] font-bold"
                    : "bg-[#1e2025] text-[#9ba1a6]"
                }`}
              >
                <Compass size={18} />
              </div>
              <span
                className={`text-[11px] mt-0.5 ${
                  activeWorkspaceNav === "explore"
                    ? "font-semibold text-[#A78BFA]"
                    : "font-medium"
                }`}
              >
                Explore
              </span>
            </button>

            {isJamFeatureEnabled && (
              <button
                type="button"
                onClick={() => {
                  hapticsLight();
                  toggleJamPanel();
                }}
                className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[44px] transition-colors ${
                  isJamOpen || isJamPlaying
                    ? "text-[#A78BFA]"
                    : "text-[#9ba1a6] hover:text-[#f0f2f5]"
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                    isJamOpen || isJamPlaying
                      ? "bg-[#6E53CC]/25 text-[#A78BFA] font-bold"
                      : "bg-[#1e2025] text-[#9ba1a6]"
                  }`}
                >
                  {isJamPlaying ? (
                    <EqualizerBars isPlaying={true} barColor="bg-[#A78BFA]" />
                  ) : (
                    <Radio size={18} />
                  )}
                </div>
                <span
                  className={`text-[11px] mt-0.5 ${
                    isJamOpen || isJamPlaying
                      ? "font-semibold text-[#A78BFA]"
                      : "font-medium"
                  }`}
                >
                  Jam
                </span>
              </button>
            )}
          </div>
        </nav>

      {/* ── Center Chat Panel ───────────────────────────────────────── */}
      <div
        className={`flex-1 h-full min-w-0 flex flex-col ${
          !mobileChatOpen
            ? "hidden md:flex"
            : "flex pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0"
        }`}
      >
        {activeWorkspaceNav === "invites" && groupInvitesEnabled ? (
          <ChannelInvitesInbox
            currentUserId={user.id}
            onAcceptedChannel={(channel) => {
              handleSelectChannel(channel);
            }}
          />
        ) : activeWorkspaceNav === "plans" ? (
          <PlansCalendarPage
            userId={user.id}
            friends={queries.friendsToShow}
            channels={queries.channels}
            refreshToken={realtime.planEvents.length}
            onBack={() => setMobileChatOpen(false)}
          />
        ) : isEmptyState ? (
          <div className="flex-1 flex flex-col h-full bg-[#09090b]">
            <EmptyState
              onCreateChannel={handleCreateChannel}
              friends={queries.friendsToShow}
              sidebarCollapsed={sidebarCollapsed}
              onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
            />
          </div>
        ) : !hasActiveConversation ? (
          <div className="grid flex-1 place-items-center bg-[var(--oc-bg-chat)] px-4 text-sm">
            <p role="status">{queries.channelsLoading || queries.friendsLoading
              ? "Loading conversations…"
              : "Choose a conversation to see its messages."}</p>
          </div>
        ) : (
          <OnechatChatContainer
            channel={selection.selectedChannel}
            friend={selection.selectedFriend}
            messages={realtime.messages}
            planEvents={realtime.planEvents}
            deletedMessageIds={realtime.deletedMessageIds}
            sendMessage={realtime.sendMessage}
            connected={realtime.connected}
            currentUser={user}
            sendDelivered={realtime.sendDelivered}
            typing={realtime.typing}
            getTypingUsers={realtime.getTypingUsers}
            startTyping={realtime.startTyping}
            stopTyping={realtime.stopTyping}
            onBack={() => {
              if (beforeLeaveChatRef.current?.() !== false) setMobileChatOpen(false);
            }}
            beforeLeaveChatRef={beforeLeaveChatRef}
            channelMembers={queries.channelMembers}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
            rightPanelOpen={rightPanelOpen}
            onToggleRightPanel={() => setRightPanelOpen((prev) => !prev)}
            onOpenMembersPanel={() => {
              setRightPanelTabRequest({ tab: "members", nonce: Date.now() });
              setRightPanelOpen(true);
            }}
            onPlansUpdated={handlePlansUpdated}
            onTimelineMessages={messageActionsEnabled ? storeTimeline : undefined}
          />
        )}
      </div>

      {/* ── Right Context & Details Panel ───────────────────────────── */}
      {hasActiveConversation && activeWorkspaceNav !== "plans" && (
        <OnechatDetailsPanel
          channel={selection.selectedChannel}
          friend={selection.selectedFriend}
          members={queries.channelMembers}
          plans={currentPlans}
          messages={messageActionsEnabled ? (timeline.key === conversationKey ? timeline.messages : []) : realtime.messages}
          currentUserID={user.id}
          isOpen={rightPanelOpen}
          onClose={() => setRightPanelOpen(false)}
          requestedTab={rightPanelTabRequest}
          onFriendRemoved={() => selection.setSelectedFriend(null)}
          onPlanChanged={(updated) => {
            setCurrentPlans((prev) =>
              prev.map((p) => (p.id === updated.id ? updated : p))
            );
          }}
          onPlanDeleted={(planId) => {
            setCurrentPlans((prev) => prev.filter((plan) => plan.id !== planId));
          }}
        />
      )}
    </div>
  );
}
