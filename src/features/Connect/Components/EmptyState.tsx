"use client";

import React from "react";
import { Plus, UserPlus, Hash } from "lucide-react";
import CreateChannelModal from "./CreateChannelModal";
import { SidebarToggleIcon } from "@/src/shared/components/icons/SidebarIcons";
import { useChannelStore } from "@/src/app/stores/channelStores";
import * as channelApi from "@/src/lib/channel/api";
import type { Friends } from "@/src/types/friends";
import Link from "next/link";

interface EmptyStateProps {
  onCreateChannel?: (name: string, memberIds: string[]) => Promise<void> | void;
  friends?: Friends[];
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export default function EmptyState({
  onCreateChannel,
  friends = [],
  sidebarCollapsed,
  onToggleSidebar,
}: EmptyStateProps) {
  const { createChannel: storeCreateChannel } = useChannelStore();

  const handleCreate = async (name: string, memberIds: string[]) => {
    if (onCreateChannel) {
      await onCreateChannel(name, memberIds);
    } else {
      const created: any = await storeCreateChannel(name);
      const channelId = created?.id || created?.channel?.id;
      if (channelId && memberIds.length > 0) {
        await Promise.allSettled(
          memberIds.map((uid) => channelApi.addChannelMember(channelId, uid))
        );
      }
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--oc-bg-chat)] text-[var(--oc-text-primary)] px-6">
      <div className="flex flex-col items-center space-y-6 text-center max-w-md">
        <div className="w-16 h-16 rounded-2xl bg-[var(--oc-bg-subtle-accent)] text-[var(--oc-accent)] border border-[var(--oc-border)] flex items-center justify-center shadow-lg">
          <Hash size={32} />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--oc-text-primary)]">
            Welcome to Onechat
          </h1>
          <p className="text-sm text-[var(--oc-text-secondary)] leading-relaxed">
            You don’t have any active channels or conversations yet. Start by creating
            a channel or connecting with friends.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <CreateChannelModal
            onCreateChannel={handleCreate}
            friends={friends}
          >
            <button
              type="button"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--oc-accent)] hover:bg-[var(--oc-accent-hover)] text-white text-xs font-semibold transition-colors shadow-sm cursor-pointer"
            >
              <Plus size={16} />
              <span>Create Channel</span>
            </button>
          </CreateChannelModal>
          <Link
            href="/friend-requests"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--oc-bg-surface)] hover:bg-[var(--oc-bg-hover)] text-[#f4f4f5] border border-[var(--oc-border)] text-xs font-semibold transition-colors"
          >
            <UserPlus size={16} className="text-[var(--oc-accent)]" />
            <span>Add Friends</span>
          </Link>

          {sidebarCollapsed && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--oc-bg-subtle-accent)] hover:opacity-90 text-[var(--oc-accent)] border border-[var(--oc-accent)]/30 text-xs font-semibold transition-colors cursor-pointer"
              title="Open Conversations Sidebar"
            >
              <SidebarToggleIcon className="w-4 h-4" />
              <span>Open Sidebar</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
