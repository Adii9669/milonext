"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Hash, Loader2, Search, Send, UserPlus, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/src/shared/components/ui/dialog";
import { channelApi, friendApi } from "@/src/lib/api";
import { isGroupInvitesEnabled } from "@/src/features/Channels/utils/featureFlag";
import type {
  CandidateStatus,
  ChannelInvite,
  MemberCandidate,
  UserLookupResult,
} from "@/src/types/channel";
import type { Friends } from "@/src/types/friends";

interface AddChannelMembersModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channelId: string;
  channelName: string;
  existingMemberIds: Set<string>;
}

export function buildCandidateList(
  friends: Friends[],
  existingMemberIds: Set<string>,
  invitedIds: Set<string>,
  searchQuery: string
): MemberCandidate[] {
  const q = searchQuery.trim().toLowerCase();
  return friends
    .filter((f) => f.status === "accepted")
    .filter((f) => {
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        (f.username || "").toLowerCase().includes(q)
      );
    })
    .map((f) => {
      const status: CandidateStatus = existingMemberIds.has(f.id)
        ? "member"
        : invitedIds.has(f.id)
        ? "invited"
        : "available";
      return {
        id: f.id,
        name: f.name,
        username: f.username,
        avatar: f.avatar || f.image,
        status,
      };
    });
}

export function AddChannelMembersModal({
  open,
  onOpenChange,
  channelId,
  channelName,
  existingMemberIds,
}: AddChannelMembersModalProps) {
  const queryClient = useQueryClient();
  const idInvitesEnabled = isGroupInvitesEnabled();
  const [activeTab, setActiveTab] = useState<"connections" | "byId">("connections");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Add by ID state
  const [publicIdInput, setPublicIdInput] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<UserLookupResult | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [inviteSentSuccess, setInviteSentSuccess] = useState(false);

  useEffect(() => {
    if (!open) {
      setActiveTab("connections");
      setSearchTerm("");
      setSelectedIds([]);
      setSubmitting(false);
      setErrorMessage("");
      setPublicIdInput("");
      setLookupLoading(false);
      setLookupResult(null);
      setLookupError("");
      setInviteSentSuccess(false);
    }
  }, [open]);

  const { data: friends = [], isLoading: loadingFriends } = useQuery<Friends[]>({
    queryKey: ["friends"],
    queryFn: friendApi.getFriends,
    enabled: open,
    staleTime: 30_000,
  });

  const { data: pendingInvites = [] } = useQuery<ChannelInvite[]>({
    queryKey: ["channelInvites", channelId],
    queryFn: async () => {
      try {
        const res = await channelApi.getChannelInvites(channelId);
        return Array.isArray(res) ? res : res?.invites ?? [];
      } catch {
        return [];
      }
    },
    enabled: open && idInvitesEnabled && Boolean(channelId),
    staleTime: 15_000,
  });

  const invitedIds = useMemo(
    () =>
      new Set(
        pendingInvites
          .filter((i) => i.status === "pending")
          .map((i) => i.inviteeId)
      ),
    [pendingInvites]
  );

  const candidates = useMemo(
    () => buildCandidateList(friends, existingMemberIds, invitedIds, searchTerm),
    [friends, existingMemberIds, invitedIds, searchTerm]
  );

  const toggleCandidate = (candidate: MemberCandidate) => {
    if (candidate.status !== "available" || submitting) return;
    setSelectedIds((prev) =>
      prev.includes(candidate.id)
        ? prev.filter((id) => id !== candidate.id)
        : [...prev, candidate.id]
    );
  };

  const handleAddSelected = async () => {
    if (selectedIds.length === 0 || submitting) return;
    setSubmitting(true);
    setErrorMessage("");

    try {
      await Promise.all(
        selectedIds.map((uid) => channelApi.addChannelMember(channelId, uid))
      );
      await queryClient.invalidateQueries({ queryKey: ["channelMembers", channelId] });
      onOpenChange(false);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not add selected connections."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = publicIdInput.trim();
    if (!trimmed || lookupLoading) return;

    setLookupLoading(true);
    setLookupError("");
    setLookupResult(null);
    setInviteSentSuccess(false);

    try {
      const res = (await channelApi.lookupUserByPublicId(
        channelId,
        trimmed
      )) as UserLookupResult;
      setLookupResult(res);
    } catch (err: unknown) {
      setLookupError(
        err instanceof Error ? err.message : "User not found."
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleByIdAction = async () => {
    if (!lookupResult || submitting) return;
    setSubmitting(true);
    setLookupError("");

    try {
      if (lookupResult.relationship === "connection") {
        await channelApi.addChannelMember(channelId, lookupResult.id);
        await queryClient.invalidateQueries({
          queryKey: ["channelMembers", channelId],
        });
        onOpenChange(false);
      } else if (lookupResult.relationship === "none") {
        await channelApi.createChannelInvite(channelId, lookupResult.publicId);
        await queryClient.invalidateQueries({
          queryKey: ["channelInvites", channelId],
        });
        setInviteSentSuccess(true);
        setLookupResult((prev) =>
          prev ? { ...prev, relationship: "invited" } : prev
        );
      }
    } catch (err: unknown) {
      setLookupError(
        err instanceof Error ? err.message : "Action failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full h-dvh sm:h-auto sm:max-w-[480px] rounded-none sm:rounded-2xl bg-[#16161C] border border-[#2C2C38] text-[#F4F4F5] p-0 overflow-hidden shadow-2xl flex flex-col [&_[data-slot='dialog-close']]:text-[#A1A1AA] [&_[data-slot='dialog-close']]:hover:text-white">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-[#262630] bg-[#1A1A22] text-left shrink-0 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#6E53CC]/20 border border-[#6E53CC]/40 text-[#A78BFA] flex items-center justify-center shrink-0">
              <UserPlus size={17} />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-[#F4F4F5]">
                Add Members to #{channelName}
              </DialogTitle>
              <DialogDescription className="text-xs text-[#A1A1AA] mt-0.5">
                {idInvitesEnabled
                  ? "Add connections directly or invite someone by their ID."
                  : "Select connections to add directly to this channel."}
              </DialogDescription>
            </div>
          </div>

          {/* Mode Tabs (Add by ID shown when Group Invites flag is enabled) */}
          {idInvitesEnabled && (
            <div className="flex items-center gap-1.5 pt-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "connections"}
                onClick={() => setActiveTab("connections")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === "connections"
                    ? "bg-[#6E53CC] text-white"
                    : "bg-[#23232C] text-[#A1A1AA] hover:text-white"
                }`}
              >
                Connections
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "byId"}
                onClick={() => setActiveTab("byId")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === "byId"
                    ? "bg-[#6E53CC] text-white"
                    : "bg-[#23232C] text-[#A1A1AA] hover:text-white"
                }`}
              >
                Add by ID
              </button>
            </div>
          )}
        </DialogHeader>

        <div className="flex-1 px-6 py-4 space-y-3 overflow-y-auto oc-scroll">
          {activeTab === "connections" ? (
            <>
              <div className="flex items-center gap-2 rounded-lg bg-[#202028] border border-[#323240] px-3 py-2 focus-within:border-[#6E53CC] focus-within:ring-1 focus-within:ring-[#6E53CC]">
                <Search size={15} className="text-[#71717A] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search connections..."
                  aria-label="Search connections"
                  className="w-full bg-transparent text-xs text-[#F4F4F5] placeholder:text-[#71717A] outline-none"
                />
              </div>

              <div className="rounded-xl border border-[#282832] bg-[#1A1A21] max-h-64 overflow-y-auto oc-scroll divide-y divide-[#25252E]">
                {loadingFriends ? (
                  <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs text-[#A1A1AA]">
                    <Loader2 size={14} className="animate-spin text-[#A78BFA]" />
                    <span>Loading connections...</span>
                  </div>
                ) : candidates.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[#71717A] flex flex-col items-center gap-1.5">
                    <Users size={18} className="opacity-60" />
                    <span>No matching connections found.</span>
                  </div>
                ) : (
                  candidates.map((candidate) => {
                    const isSelected = selectedIds.includes(candidate.id);
                    const isDisabled = candidate.status !== "available";
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        disabled={isDisabled || submitting}
                        onClick={() => toggleCandidate(candidate)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors ${
                          isDisabled
                            ? "opacity-55 cursor-not-allowed"
                            : "hover:bg-[#22222C] cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-[#242036] border border-[#6E53CC]/30 text-[#C4B5FD] flex items-center justify-center text-xs font-bold shrink-0">
                            {candidate.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#F4F4F5] truncate">
                              {candidate.name}
                            </p>
                            {candidate.username && (
                              <p className="text-[11px] text-[#71717A] truncate">
                                @{candidate.username}
                              </p>
                            )}
                          </div>
                        </div>

                        {candidate.status === "member" ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#25252E] text-[#A1A1AA] text-[10px] font-semibold">
                            Member
                          </span>
                        ) : candidate.status === "invited" ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
                            Invited
                          </span>
                        ) : (
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                              isSelected
                                ? "bg-[#6E53CC] border-[#6E53CC] text-white"
                                : "border-[#3A3A48] bg-[#202028]"
                            }`}
                          >
                            {isSelected && <Check size={12} />}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {errorMessage && (
                <p role="alert" className="text-xs text-red-400">
                  {errorMessage}
                </p>
              )}
            </>
          ) : (
            <form onSubmit={(e) => void handleLookup(e)} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="lookup-public-id"
                  className="block text-xs font-semibold text-[#E4E4E7]"
                >
                  Enter exact user ID
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 rounded-lg bg-[#202028] border border-[#323240] px-3 py-2 focus-within:border-[#6E53CC] focus-within:ring-1 focus-within:ring-[#6E53CC]">
                    <Hash size={14} className="text-[#A78BFA] shrink-0" />
                    <input
                      id="lookup-public-id"
                      type="text"
                      autoFocus
                      value={publicIdInput}
                      onChange={(e) => {
                        setPublicIdInput(e.target.value);
                        // Clear lookup result immediately when ID changes
                        if (lookupResult) setLookupResult(null);
                        if (lookupError) setLookupError("");
                        if (inviteSentSuccess) setInviteSentSuccess(false);
                      }}
                      placeholder="Paste exact shareable ID..."
                      className="w-full bg-transparent text-xs text-[#F4F4F5] placeholder:text-[#71717A] outline-none font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!publicIdInput.trim() || lookupLoading}
                    className="px-3.5 py-2 rounded-lg bg-[#262632] hover:bg-[#30303E] border border-[#343442] text-xs font-semibold text-[#F4F4F5] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {lookupLoading ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      "Find"
                    )}
                  </button>
                </div>
              </div>

              {lookupError && (
                <p role="alert" className="text-xs text-red-400">
                  {lookupError}
                </p>
              )}

              {inviteSentSuccess && (
                <p role="status" className="text-xs text-emerald-400">
                  Invite sent. They will join once they accept.
                </p>
              )}

              {lookupResult && (
                <div className="p-3.5 rounded-xl bg-[#1D1D25] border border-[#2C2C38] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#242036] border border-[#6E53CC]/30 text-[#C4B5FD] flex items-center justify-center text-xs font-bold shrink-0">
                      {lookupResult.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F4F4F5] truncate">
                        {lookupResult.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#71717A] truncate">
                        {lookupResult.publicId}
                      </p>
                    </div>
                  </div>

                  {lookupResult.relationship === "member" ? (
                    <span className="px-2.5 py-1 rounded-full bg-[#25252E] text-[#A1A1AA] text-[11px] font-semibold">
                      Member
                    </span>
                  ) : lookupResult.relationship === "invited" ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-semibold">
                      Invited
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleByIdAction()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#6E53CC] hover:bg-[#7E64E0] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {submitting ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Send size={12} />
                      )}
                      <span>
                        {lookupResult.relationship === "connection"
                          ? "Add to group"
                          : "Send invite"}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </form>
          )}
        </div>

        <DialogFooter className="px-6 py-4 border-t border-[#262630] bg-[#1A1A22] flex-row items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 rounded-lg bg-[#24242E] hover:bg-[#2E2E3A] text-[#E4E4E7] border border-[#323240] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {activeTab === "byId" ? "Done" : "Cancel"}
          </button>
          {activeTab === "connections" && (
            <button
              type="button"
              disabled={selectedIds.length === 0 || submitting}
              onClick={() => void handleAddSelected()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#6E53CC] hover:bg-[#7E64E0] text-white text-xs font-semibold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Adding...</span>
                </>
              ) : (
                <span>Add ({selectedIds.length})</span>
              )}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
