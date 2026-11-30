"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useAuth }
from "@/src/features/auth/hooks/useAuth";

import { useChatRealtime }
from "@/src/features/Chat/hooks/useChatRealtime";

import { useChatQueries }
from "@/src/features/Chat/hooks/useChatQuries";

import { useChatSelection }
from "@/src/features/Chat/hooks/useChatSelection";

export function useConnectPage() {

    const {
        user,
        loading: authLoading,
    } = useAuth();

    const queryClient = useQueryClient();

    // When another user creates a channel/group, refresh the channels list
    // so the new conversation appears instantly without a page reload.
    const onChannelCreated = () => {
        queryClient.invalidateQueries({ queryKey: ["channels"] });
    };

    const realtime =
        useChatRealtime(user, onChannelCreated);

    const selection =
        useChatSelection({
            channels: [],
            friendsToShow: [],
            joinChannel:
                realtime.joinChannel,

            leaveChannel:
                realtime.leaveChannel,
        });

    const queries =
        useChatQueries(
            user,
            selection.selectedChannel
        );

    const storageKey = user?.id ? `onechat:last-conversation:${user.id}` : null;

    useEffect(() => {
        if (!storageKey || selection.selectedChannel || selection.selectedFriend ||
            queries.channelsLoading || queries.friendsLoading) return;

        const friends = queries.friendsToShow.filter((friend) => friend.status === "accepted");
        const saved = localStorage.getItem(storageKey);
        const channel = queries.channels.find((item) => saved === `channel:${item.id}`) ?? queries.channels[0];
        const savedFriend = friends.find((friend) => saved === `dm:${friend.id}`);
        if (savedFriend) {
            selection.handleSelectFriend(savedFriend);
        } else if (channel) {
            selection.handleSelectChannel(channel);
        } else if (friends[0]) {
            selection.handleSelectFriend(friends[0]);
        }
    }, [
        storageKey,
        queries.channels,
        queries.channelsLoading,
        queries.friendsToShow,
        queries.friendsLoading,
        selection,
    ]);

    useEffect(() => {
        if (!storageKey) return;
        const channel = selection.selectedChannel;
        const friend = selection.selectedFriend;
        if (channel) localStorage.setItem(storageKey, `channel:${channel.id}`);
        else if (friend?.status === "accepted") localStorage.setItem(storageKey, `dm:${friend.id}`);
    }, [storageKey, selection.selectedChannel, selection.selectedFriend]);

    const isEmptyState =

        !queries.channelsLoading && !queries.friendsLoading &&

        queries.channels.length === 0 &&

        !queries.friendsToShow.some((friend) => friend.status === "accepted");

    return {

        user,

        authLoading,

        realtime,

        queries,

        selection,

        isEmptyState,
    };
}
