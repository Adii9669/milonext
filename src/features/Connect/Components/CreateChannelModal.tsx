"use client";

import React, { ReactNode, useEffect, useMemo, useState } from "react";
import {
  Check,
  Hash,
  Loader2,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/src/shared/components/ui/dialog";
import * as userApi from "@/src/lib/user/api";
import type { Friends } from "@/src/types/friends";

export interface SelectedMember {
  id: string;
  username: string;
}

interface CreateChannelModalProps {
  onCreateChannel: (name: string, memberIds: string[]) => Promise<void> | void;
  friends?: Friends[];
  children: ReactNode;
}

export default function CreateChannelModal({
  onCreateChannel,
  friends = [],
  children,
}: CreateChannelModalProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<SelectedMember[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<SelectedMember[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Reset modal state whenever it closes
  useEffect(() => {
    if (!open) {
      setName("");
      setNameError(null);
      setSearchTerm("");
      setSearchResults([]);
      setSearching(false);
      setSelectedMembers([]);
      setSubmitting(false);
      setSubmitError(null);
    }
  }, [open]);

  // Debounced user search
  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!open || trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);

    const timer = setTimeout(async () => {
      try {
        const res = await userApi.searchUsers(trimmed);
        if (cancelled) return;
        const users = (res?.users ?? []) as Array<{ id: string; username: string }>;
        setSearchResults(
          users.map((u) => ({
            id: u.id,
            username: u.username,
          }))
        );
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, searchTerm]);

  const selectedIds = useMemo(
    () => new Set(selectedMembers.map((m) => m.id)),
    [selectedMembers]
  );

  const normalizedFriends: SelectedMember[] = useMemo(
    () =>
      friends.map((f) => ({
        id: f.id,
        username: f.username || f.name || "user",
      })),
    [friends]
  );

  const toggleMember = (user: SelectedMember) => {
    setSelectedMembers((prev) =>
      prev.some((m) => m.id === user.id)
        ? prev.filter((m) => m.id !== user.id)
        : [...prev, user]
    );
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = name.trim().replace(/^#+/, "").trim();
    if (!cleaned) {
      setNameError("Please enter a channel name.");
      return;
    }

    setNameError(null);
    setSubmitError(null);
    setSubmitting(true);

    try {
      await onCreateChannel(
        cleaned,
        selectedMembers.map((m) => m.id)
      );
      setOpen(false);
    } catch (err: any) {
      setSubmitError(err?.message || "Could not create channel. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const displayedPeople =
    searchTerm.trim().length >= 2 ? searchResults : normalizedFriends;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[480px] bg-[#16161C] border border-[#2C2C38] text-[#F4F4F5] p-0 overflow-hidden shadow-2xl [&_[data-slot='dialog-close']]:text-[#A1A1AA] [&_[data-slot='dialog-close']]:hover:text-white">
        <form onSubmit={handleSubmit} className="flex flex-col">
          {/* Header */}
          <DialogHeader className="px-6 pt-5 pb-4 border-b border-[#262630] bg-[#1A1A22] text-left">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#6E53CC]/20 border border-[#6E53CC]/40 text-[#A78BFA] flex items-center justify-center shrink-0">
                <Hash size={17} />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold text-[#F4F4F5]">
                  Create a Channel
                </DialogTitle>
                <DialogDescription className="text-xs text-[#A1A1AA] mt-0.5">
                  Name your channel and find people to add or invite.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Body */}
          <div className="px-6 py-5 space-y-4 max-h-[68vh] overflow-y-auto oc-scroll">
            {/* Channel Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="create-channel-name"
                className="block text-xs font-semibold text-[#E4E4E7]"
              >
                Channel Name <span className="text-red-400">*</span>
              </label>
              <div className="flex items-center gap-2 rounded-lg bg-[#202028] border border-[#323240] px-3 py-2 focus-within:border-[#6E53CC] focus-within:ring-1 focus-within:ring-[#6E53CC] transition-all">
                <Hash size={16} className="text-[#A78BFA] shrink-0" />
                <input
                  id="create-channel-name"
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="e.g. design-circle"
                  className="w-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] outline-none"
                />
              </div>
              {nameError && (
                <p className="text-xs text-red-400">{nameError}</p>
              )}
            </div>

            {/* Selected Members Chips */}
            {selectedMembers.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E4E4E7]">
                    People to invite
                  </span>
                  <span className="text-[#A78BFA] font-medium">
                    {selectedMembers.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 p-2 rounded-lg bg-[#1D1D25] border border-[#2C2C38]">
                  {selectedMembers.map((member) => (
                    <span
                      key={member.id}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-[#6E53CC]/20 border border-[#6E53CC]/40 text-xs font-medium text-[#E9D5FF]"
                    >
                      <span>@{member.username}</span>
                      <button
                        type="button"
                        onClick={() => toggleMember(member)}
                        className="p-0.5 rounded-full hover:bg-[#6E53CC]/40 text-[#C4B5FD] hover:text-white transition-colors cursor-pointer"
                        aria-label={`Remove ${member.username}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Find People */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="create-channel-search"
                  className="text-xs font-semibold text-[#E4E4E7] flex items-center gap-1.5"
                >
                  <UserPlus size={14} className="text-[#A78BFA]" />
                  <span>Find &amp; Add People</span>
                </label>
                <span className="text-[11px] text-[#71717A]">Optional</span>
              </div>

              <div className="flex items-center gap-2 rounded-lg bg-[#202028] border border-[#323240] px-3 py-2 focus-within:border-[#6E53CC] focus-within:ring-1 focus-within:ring-[#6E53CC] transition-all">
                <Search size={15} className="text-[#71717A] shrink-0" />
                <input
                  id="create-channel-search"
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by username (min 2 chars)..."
                  className="w-full bg-transparent text-xs text-[#F4F4F5] placeholder:text-[#71717A] outline-none"
                />
                {searching && (
                  <Loader2 size={14} className="animate-spin text-[#A78BFA] shrink-0" />
                )}
              </div>

              {/* People List (Search results or Friends quick-pick) */}
              <div className="rounded-lg border border-[#282832] bg-[#1A1A21] max-h-44 overflow-y-auto oc-scroll divide-y divide-[#25252E]">
                {searchTerm.trim().length === 1 ? (
                  <p className="px-3 py-4 text-xs text-center text-[#71717A]">
                    Type at least 2 characters to search users...
                  </p>
                ) : searching ? (
                  <p className="px-3 py-4 text-xs text-center text-[#A1A1AA]">
                    Searching users...
                  </p>
                ) : displayedPeople.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-center text-[#71717A] flex flex-col items-center gap-1">
                    <Users size={16} className="opacity-60" />
                    <span>
                      {searchTerm.trim().length >= 2
                        ? `No users found matching "${searchTerm.trim()}"`
                        : "Search by username above to find people to add."}
                    </span>
                  </div>
                ) : (
                  displayedPeople.map((person) => {
                    const isSelected = selectedIds.has(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => toggleMember(person)}
                        className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-[#22222C] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-[#2A2640] border border-[#6E53CC]/30 text-[#C4B5FD] flex items-center justify-center text-xs font-bold shrink-0">
                            {person.username.slice(0, 2).toUpperCase()}
                          </div>
                          <span className="text-xs font-medium text-[#F4F4F5] truncate">
                            @{person.username}
                          </span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                            isSelected
                              ? "bg-[#6E53CC] text-white"
                              : "bg-[#262632] text-[#C4B5FD] hover:bg-[#30303E]"
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check size={12} />
                              <span>Added</span>
                            </>
                          ) : (
                            <span>Add</span>
                          )}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {submitError && (
              <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                {submitError}
              </div>
            )}
          </div>

          {/* Footer */}
          <DialogFooter className="px-6 py-4 border-t border-[#262630] bg-[#1A1A22] flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#24242E] hover:bg-[#2E2E3A] text-[#E4E4E7] border border-[#323240] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#6E53CC] hover:bg-[#7E64E0] text-white text-xs font-semibold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>
                    {selectedMembers.length > 0
                      ? "Creating & Inviting..."
                      : "Creating..."}
                  </span>
                </>
              ) : (
                <span>
                  {selectedMembers.length > 0
                    ? `Create & Invite (${selectedMembers.length})`
                    : "Create Channel"}
                </span>
              )}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
