export interface Channel {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;

  // role of *current user* in this channel
  role: "member" | "admin" | "owner";
}

export interface ChannelMember {
  userID: string;
  username: string;
  role: "member" | "admin" | "owner";
}

export type CandidateStatus = "available" | "member" | "invited";

export interface MemberCandidate {
  id: string;
  name: string;
  username?: string;
  publicId?: string;
  avatar?: string;
  status: CandidateStatus;
}

export type ChannelInviteStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "cancelled"
  | "expired";

export interface ChannelInvite {
  id: string;
  channelId: string;
  channelName?: string;
  inviterId: string;
  inviterName?: string;
  inviteeId: string;
  inviteeName?: string;
  inviteePublicId?: string;
  status: ChannelInviteStatus;
  createdAt: string;
  expiresAt: string;
  respondedAt?: string | null;
}

export interface UserLookupResult {
  id: string;
  name: string;
  avatar?: string;
  publicId: string;
  relationship: "none" | "connection" | "member" | "invited";
}
