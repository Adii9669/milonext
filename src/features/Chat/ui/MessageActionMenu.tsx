"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { getMessageActions, requestMessageRemoval } from "@/src/features/Chat/api/messageApi";
import type { Message } from "@/src/features/Chat/types/messages";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/shared/components/ui/dropdown-menu";

export function MessageActionMenu({
  message,
  currentUserId,
  onDelete,
  onReply,
  onEdit,
}: {
  message: Message;
  currentUserId: string;
  onDelete: (message: Message, scope: "me" | "everyone") => void;
  onReply?: (message: Message) => void;
  onEdit?: (message: Message) => void;
}) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const composerAction = useRef<"reply" | "edit" | null>(null);
  const actions = useQuery({
    queryKey: ["message-actions", currentUserId, message.id, message.deletedAt],
    queryFn: ({ signal }) => getMessageActions(message.id, signal),
    enabled: open,
    staleTime: 0,
    retry: false,
  });
  const allowed = actions.isFetching || actions.isError ? undefined : actions.data;

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message.content);
      setFeedback("Copied");
    } catch {
      setFeedback("Could not copy message.");
    }
  }

  return (
    <div className={`flex items-center gap-2 ${message.isMine ? "justify-end" : "justify-start"}`}>
      {feedback && <span className="text-xs text-muted-foreground" role="status">{feedback}</span>}
      <DropdownMenu open={open} onOpenChange={(value) => { setOpen(value); if (value) setFeedback(""); }}>
        <DropdownMenuTrigger asChild>
          <button type="button" className="oc-btn-icon min-h-9 min-w-9" aria-label="Message actions">
            <MoreHorizontal size={17} aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={message.isMine ? "end" : "start"}
          aria-label="Message actions"
          onCloseAutoFocus={(event) => {
            const action = composerAction.current;
            composerAction.current = null;
            if (action) {
              event.preventDefault();
              if (action === "reply") onReply?.(message);
              else onEdit?.(message);
            }
          }}
        >
          {(actions.isFetching || actions.isPending) && <DropdownMenuItem disabled>Loading actions…</DropdownMenuItem>}
          {actions.isError && <DropdownMenuItem disabled>Actions unavailable</DropdownMenuItem>}
          {allowed?.reply && onReply && (
            <DropdownMenuItem onSelect={() => { composerAction.current = "reply"; }}>
              <span aria-hidden="true" className="size-4 shrink-0 bg-current [mask:url(/reply.png)_center/contain_no-repeat]" />
              Reply
            </DropdownMenuItem>
          )}
          {allowed?.edit && onEdit && (
            <DropdownMenuItem onSelect={() => { composerAction.current = "edit"; }}>
              <Pencil size={16} /> Edit
            </DropdownMenuItem>
          )}
          {allowed?.copy && (
            <DropdownMenuItem onSelect={() => { void copyMessage(); }}>
              <Copy size={16} /> Copy
            </DropdownMenuItem>
          )}
          {allowed?.requestRemoval && (
            <DropdownMenuItem onSelect={() => {
              if (!window.confirm("Ask this message’s author to remove it?")) return;
              void requestMessageRemoval(message.id).then(
                () => setFeedback("Removal request sent."),
                (error: unknown) => setFeedback(error instanceof Error ? error.message : "Could not send removal request."),
              );
            }}>Request removal</DropdownMenuItem>
          )}
          {allowed?.deleteForMe && (
            <DropdownMenuItem onSelect={() => {
              if (window.confirm("Delete this message for you? Others will still see it.")) onDelete(message, "me");
            }}>
              <Trash2 size={16} /> Delete for me
            </DropdownMenuItem>
          )}
          {allowed?.deleteForEveryone && (
            <DropdownMenuItem onSelect={() => onDelete(message, "everyone")}>
              <Trash2 size={16} /> Delete for everyone
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
