import { apiFetch } from "../api/apiClient";

//-----------------------------------------Channels CURD----------------------------//
/**
 * Create Channel
 */
export const createChannel = async (name: string | { name: string }) => {
    const channelName = typeof name === "string" ? name : name?.name;
    return apiFetch("/api/channels/", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: channelName }),
    });
}

/**
 * Get Channels
 */
export const getChannels = async () => {
    return apiFetch("/api/channels/", {
        method: "GET",
    });
}


/** 
 * Delet Channels
 */
export const deleteChannel = async (channelId: string) => {
    return apiFetch(`/api/channels/${channelId}/`, {
        method: "DELETE",
    });
}



//-----------------------------------------Channels Members----------------------------//

export const getChannelMembers = async (channelId: string) => {
    const data = await apiFetch(`/api/channels/${channelId}/members`);
    return data.members ?? [];
}

export const addChannelMember = async (channelId: string, userId: string) => {
    return apiFetch(`/api/channels/${channelId}/members/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
    });
  
}

export const removeChannelMember = async (channelId: string, userId: string) => {
    return apiFetch(`/api/channels/${channelId}/members/${userId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
    });
}

export const updateChannelMemberRole = async (channelId: string, userId: string, role: string) => {
    return apiFetch(`/api/channels/${channelId}/members/${userId}/role`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
    });

}

//-----------------------------------------Channel Invites (Phase 4/5)----------------------------//

export const getMemberCandidates = async (channelId: string, q = "") => {
    const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return apiFetch(`/api/channels/${channelId}/member-candidates${query}`);
};

export const addChannelMembers = async (channelId: string, userIds: string[]) => {
    return apiFetch(`/api/channels/${channelId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userIds }),
    });
};

export const lookupUserByPublicId = async (channelId: string, publicId: string) => {
    return apiFetch(`/api/users/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: channelId, publicId: publicId.trim() }),
    });
};

export const createChannelInvite = async (channelId: string, publicId: string) => {
    return apiFetch(`/api/channels/${channelId}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicId: publicId.trim() }),
    });
};

export const getChannelInvites = async (channelId: string) => {
    return apiFetch(`/api/channels/${channelId}/invites`);
};

export const getMyInvites = async () => {
    return apiFetch(`/api/me/invites`);
};

export const acceptChannelInvite = async (inviteId: string) => {
    return apiFetch(`/api/invites/${inviteId}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
    });
};

export const declineChannelInvite = async (inviteId: string) => {
    return apiFetch(`/api/invites/${inviteId}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
    });
};

export const cancelChannelInvite = async (inviteId: string) => {
    return apiFetch(`/api/invites/${inviteId}`, {
        method: "DELETE",
    });
};


