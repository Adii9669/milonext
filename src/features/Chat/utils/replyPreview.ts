import type { Message } from "../types/messages";

export function replyPreview(message: Message): string {
  if (message.content.startsWith("onechat-poll-v1\n")) return "Poll";
  if (message.content.trim() && !message.fileUrl) return message.content.trim();
  if (message.mimeType?.startsWith("audio/") || message.fileName?.toLowerCase().endsWith(".m4a")) return "Voice message";
  if (message.mimeType?.startsWith("image/")) return "Photo";
  if (message.mimeType?.startsWith("video/")) return "Video";
  return message.fileName || message.content.trim() || "Message";
}
