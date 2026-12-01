import type { Message } from "../types/messages";

export function compareEditTimes(left: string | null | undefined, right: string | null | undefined): number {
  if (!left || !right) return Number(Boolean(left)) - Number(Boolean(right));
  const millis = Date.parse(left) - Date.parse(right);
  if (millis) return millis;
  const fraction = (time: string) => (time.match(/\.(\d+)/)?.[1] ?? "").padEnd(9, "0").slice(3);
  return fraction(left).localeCompare(fraction(right));
}

export function applyMessageRevision(
  message: Message, id: string, content: string, editedAt: string | null,
): Message {
  if (message.id !== id || message.deletedAt || compareEditTimes(editedAt, message.editedAt) < 0) return message;
  if (message.content === content && message.editedAt === (editedAt ?? undefined)) return message;
  return { ...message, content, editedAt: editedAt ?? undefined };
}

export function deleteMessageContent(message: Message, deletedAt: string): Message {
  return {
    ...message, deletedAt, content: "", editedAt: undefined, replyToId: undefined, removalRequested: undefined,
    fileUrl: undefined, filePreviewUrl: undefined, fileName: undefined, fileSize: undefined, mimeType: undefined,
  };
}
