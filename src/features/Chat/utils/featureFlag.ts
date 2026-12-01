export function isMessageActionsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FEATURE_MESSAGE_ACTIONS === "true";
}
