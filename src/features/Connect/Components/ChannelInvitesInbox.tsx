"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Hash,
  Inbox,
  Loader2,
  X,
} from "lucide-react";
import { channelApi } from "@/src/lib/api";
import type { Channel, ChannelInvite } from "@/src/types/channel";

interface ChannelInvitesInboxProps {
  currentUserId?: string;
  publicId?: string;
  onAcceptedChannel?: (channel: Channel) => void;
}

export function ChannelInvitesInbox({
  currentUserId,
  publicId,
  onAcceptedChannel,
}: ChannelInvitesInboxProps) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState("");
  const displayId = publicId || currentUserId || "";

  const { data, isLoading, isError } = useQuery<ChannelInvite[]>({
    queryKey: ["myChannelInvites"],
    queryFn: async () => {
      const res = await channelApi.getMyInvites();
      return Array.isArray(res) ? res : res?.invites ?? [];
    },
    staleTime: 15_000,
  });

  const invites = (data ?? []).filter((inv) => inv.status === "pending");

  const acceptMutation = useMutation({
    mutationFn: (inviteId: string) => channelApi.acceptChannelInvite(inviteId),
    onSuccess: (res: { channel?: Channel } | undefined) => {
      setActionError("");
      void queryClient.invalidateQueries({ queryKey: ["myChannelInvites"] });
      void queryClient.invalidateQueries({ queryKey: ["channels"] });
      if (res?.channel) {
        onAcceptedChannel?.(res.channel);
      }
    },
    onError: (err: unknown) => {
      setActionError(
        err instanceof Error ? err.message : "Could not accept invite."
      );
    },
  });

  const declineMutation = useMutation({
    mutationFn: (inviteId: string) => channelApi.declineChannelInvite(inviteId),
    onSuccess: () => {
      setActionError("");
      void queryClient.invalidateQueries({ queryKey: ["myChannelInvites"] });
    },
    onError: (err: unknown) => {
      setActionError(
        err instanceof Error ? err.message : "Could not decline invite."
      );
    },
  });

  const handleCopyId = async () => {
    if (!displayId || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard.writeText(displayId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#18181D] text-[#F4F4F5] overflow-y-auto oc-scroll p-5 sm:p-8">
      <div className="max-w-2xl w-full mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#6E53CC]/20 border border-[#6E53CC]/40 text-[#A78BFA] flex items-center justify-center shrink-0">
            <Inbox size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#F4F4F5]">Group Invites</h1>
            <p className="text-xs text-[#A1A1AA]">
              Share your ID with group admins or accept pending invitations.
            </p>
          </div>
        </div>

        {/* Own Shareable ID Card */}
        {displayId && (
          <div className="p-4 rounded-xl bg-[#1D1D25] border border-[#2C2C38] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA] block">
                Your ID
              </span>
              <p className="text-sm font-mono text-[#F4F4F5] truncate mt-0.5">
                {displayId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyId()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#262632] hover:bg-[#30303E] border border-[#383846] text-xs font-semibold text-[#E9D5FF] transition-colors shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={13} className="text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy size={13} />
                  <span>Copy ID</span>
                </>
              )}
            </button>
          </div>
        )}

        {actionError && (
          <p role="alert" className="text-xs text-red-400">
            {actionError}
          </p>
        )}

        {/* Pending Invites List */}
        <div className="space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
            Pending Invitations ({invites.length})
          </h2>

          {isLoading ? (
            <div className="p-6 rounded-xl bg-[#1D1D25] border border-[#2C2C38] flex items-center justify-center gap-2 text-xs text-[#A1A1AA]">
              <Loader2 size={15} className="animate-spin text-[#A78BFA]" />
              <span>Loading invites...</span>
            </div>
          ) : isError ? (
            <div className="p-5 rounded-xl bg-[#1D1D25] border border-[#2C2C38] text-xs text-[#A1A1AA] text-center">
              Invites are not available yet on this server.
            </div>
          ) : invites.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#1D1D25] border border-[#2C2C38] text-center space-y-1.5">
              <Inbox size={22} className="mx-auto text-[#71717A]" />
              <p className="text-sm font-semibold text-[#F4F4F5]">
                No pending invites
              </p>
              <p className="text-xs text-[#71717A]">
                When someone invites you to a group by ID, it will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {invites.map((invite) => {
                const busy =
                  acceptMutation.isPending || declineMutation.isPending;
                return (
                  <div
                    key={invite.id}
                    className="p-4 rounded-xl bg-[#1D1D25] border border-[#2C2C38] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#242036] border border-[#6E53CC]/35 text-[#A78BFA] flex items-center justify-center shrink-0">
                        <Hash size={17} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F4F4F5] truncate">
                          {invite.channelName || "Group Channel"}
                        </p>
                        <p className="text-xs text-[#A1A1AA] mt-0.5">
                          Invited by{" "}
                          <span className="text-[#E4E4E7] font-medium">
                            {invite.inviterName || "Admin"}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => declineMutation.mutate(invite.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#262632] hover:bg-[#323240] text-xs font-semibold text-[#E4E4E7] border border-[#343442] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <X size={13} />
                        <span>Decline</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => acceptMutation.mutate(invite.id)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#6E53CC] hover:bg-[#7E64E0] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check size={13} />
                        <span>Accept</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
