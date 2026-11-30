"use client";

import React from "react";
import { Loader2, Pause, Play, Radio, X } from "lucide-react";
import { useJamStore } from "../store/useJamStore";
import { EqualizerBars } from "./EqualizerBars";
import { isJamEnabled } from "../utils/featureFlag";

/**
 * Compact audio player submerged inside the chat topbar header when a Jam
 * station or track is active, keeping the bottom composer and sidebar clear.
 */
export const HeaderJamPlayer: React.FC = () => {
  const isFeatureEnabled = isJamEnabled();
  const currentStation = useJamStore((s) => s.currentStation);
  const playbackState = useJamStore((s) => s.playbackState);
  const togglePlayPause = useJamStore((s) => s.togglePlayPause);
  const stop = useJamStore((s) => s.stop);
  const openPanel = useJamStore((s) => s.openPanel);

  if (!isFeatureEnabled || !currentStation) return null;

  const isPlaying = playbackState === "playing";
  const isLoading = playbackState === "loading";
  const isLiveRadio =
    !currentStation.provider || currentStation.provider === "radio";

  return (
    <div
      role="region"
      aria-label="Now playing in header"
      className="hidden md:flex items-center gap-2.5 max-w-[280px] lg:max-w-[340px] px-2.5 py-1 rounded-full bg-[#18181D] border border-[#2C2C36] shadow-xs transition-all"
    >
      {/* Clickable preview area opens the full Jam panel */}
      <button
        type="button"
        onClick={() => openPanel()}
        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group focus:outline-none"
        title="Open full Jam player"
      >
        <div className="w-6 h-6 rounded-full bg-[#242036] border border-[#6E53CC]/35 flex items-center justify-center shrink-0 overflow-hidden">
          {isPlaying ? (
            <EqualizerBars isPlaying={true} />
          ) : (
            <Radio size={12} className="text-[#A78BFA]" />
          )}
        </div>

        <div className="min-w-0 flex items-center gap-1.5">
          {isLiveRadio && (
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isPlaying ? "bg-emerald-400 animate-pulse" : "bg-[#71717A]"
              }`}
            />
          )}
          <span className="text-xs font-medium text-[#E4E4E7] group-hover:text-[#A78BFA] truncate transition-colors">
            {currentStation.name}
          </span>
        </div>
      </button>

      {/* Play / Pause */}
      <button
        type="button"
        onClick={() => togglePlayPause()}
        disabled={isLoading}
        aria-label={isPlaying ? "Pause Jam" : "Play Jam"}
        title={isPlaying ? "Pause" : "Play"}
        className="w-6 h-6 rounded-full bg-[#6E53CC] hover:bg-[#7E64E0] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-60"
      >
        {isLoading ? (
          <Loader2 size={12} className="animate-spin" />
        ) : isPlaying ? (
          <Pause size={12} />
        ) : (
          <Play size={12} className="ml-0.5" />
        )}
      </button>

      {/* Stop / Dismiss */}
      <button
        type="button"
        onClick={() => stop()}
        aria-label="Stop Jam"
        title="Stop and close"
        className="w-5 h-5 rounded-full text-[#71717A] hover:text-[#F4F4F5] hover:bg-[#25252E] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
      >
        <X size={12} />
      </button>
    </div>
  );
};
