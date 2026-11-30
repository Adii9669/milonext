"use client";

import React, { useMemo } from "react";
import {
  CalendarDays,
  Clock,
  MapPin,
  Pencil,
  AlertTriangle,
  Users,
  UserCheck,
} from "lucide-react";
import { PLAN_CATEGORIES } from "./PlanCategorySelector";

interface PlanReviewStepProps {
  title: string;
  description: string;
  category: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  conversationName?: string;
  isChannel?: boolean;
  onEdit: (stepNumber: number) => void;
  submitError?: string | null;
}

export function PlanReviewStep({
  title,
  description,
  category,
  date,
  startTime,
  endTime,
  location,
  conversationName,
  isChannel = false,
  onEdit,
  submitError,
}: PlanReviewStepProps) {

  const selectedCategoryObj = useMemo(() => {
    if (!category) return null;
    return PLAN_CATEGORIES.find((c) => c.id === category) || null;
  }, [category]);

  const formattedDate = useMemo(() => {
    if (!date) return "Not specified";
    try {
      const [y, m, d] = date.split("-").map(Number);
      const dateObj = new Date(y, m - 1, d);
      return dateObj.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    } catch {
      return date;
    }
  }, [date]);

  const formattedTime = useMemo(() => {
    if (!startTime) return "Not specified";

    const format12h = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      const period = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 || 12;
      return `${h12}:${String(m).padStart(2, "0")} ${period}`;
    };

    const start12 = format12h(startTime);
    if (!endTime) return start12;
    const end12 = format12h(endTime);
    return `${start12} – ${end12}`;
  }, [startTime, endTime]);

  return (
    <div className="flex-1 p-5 sm:p-6 overflow-y-auto scrollbar-none space-y-4">
      {/* Header Info */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#f4f4f5]">
          Review Your Plan
        </h2>
        <p className="text-xs text-[#a1a1aa] mt-0.5 leading-relaxed">
          Check the details below before creating your plan.
        </p>
      </div>

      {/* Submission Error Banner */}
      {submitError && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-start gap-2.5 animate-in fade-in-50 duration-150">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-semibold">Creation failed</p>
            <p className="mt-0.5 leading-relaxed">{submitError}</p>
          </div>
        </div>
      )}

      {/* ── Card A: Plan Details ──────────────────────────────────── */}
      <div className="p-4 rounded-xl bg-[#17171b] border border-[#25252b] space-y-2.5 transition-colors">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#71717a]">
            Plan Details
          </span>
          <button
            type="button"
            onClick={() => onEdit(1)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E53CC] hover:text-[#A78BFA] transition-colors cursor-pointer"
            title="Edit Details"
            aria-label="Edit Details"
          >
            <Pencil size={13} />
            <span>Edit</span>
          </button>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-[#f4f4f5] break-words">
            {title || "Untitled Plan"}
          </h3>
          <p className="text-xs text-[#a1a1aa] leading-relaxed mt-1 whitespace-pre-wrap break-words">
            {description.trim() ? description : "No description provided."}
          </p>
        </div>

        {selectedCategoryObj && (
          <div className="pt-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[rgba(110,83,204,0.18)] border border-[#6E53CC]/30 text-[11px] font-medium text-[#A78BFA]">
              <selectedCategoryObj.icon size={13} />
              <span>{selectedCategoryObj.label}</span>
            </span>
          </div>
        )}
      </div>

      {/* ── Card B: Time & Place ─────────────────────────────────── */}
      <div className="p-4 rounded-xl bg-[#17171b] border border-[#25252b] space-y-3 transition-colors">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#71717a]">
            Time & Place
          </span>
          <button
            type="button"
            onClick={() => onEdit(2)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E53CC] hover:text-[#A78BFA] transition-colors cursor-pointer"
            title="Edit Time & Place"
            aria-label="Edit Time & Place"
          >
            <Pencil size={13} />
            <span>Edit</span>
          </button>
        </div>

        <div className="space-y-2">
          {/* Date */}
          <div className="flex items-center gap-2.5 text-xs">
            <div className="w-6 h-6 rounded-md bg-[#18181c] border border-[#25252b] flex items-center justify-center shrink-0 text-[#6E53CC]">
              <CalendarDays size={14} />
            </div>
            <div className="min-w-0">
              <span className="text-[#a1a1aa] mr-1.5 font-normal">Date:</span>
              <span className="font-semibold text-[#f4f4f5]">{formattedDate}</span>
            </div>
          </div>

          {/* Time */}
          <div className="flex items-center gap-2.5 text-xs">
            <div className="w-6 h-6 rounded-md bg-[#18181c] border border-[#25252b] flex items-center justify-center shrink-0 text-[#6E53CC]">
              <Clock size={14} />
            </div>
            <div className="min-w-0">
              <span className="text-[#a1a1aa] mr-1.5 font-normal">Time:</span>
              <span className="font-semibold text-[#f4f4f5]">{formattedTime}</span>
            </div>
          </div>

          {/* Location */}
          <div className="flex items-center gap-2.5 text-xs">
            <div className="w-6 h-6 rounded-md bg-[#18181c] border border-[#25252b] flex items-center justify-center shrink-0 text-[#6E53CC]">
              <MapPin size={14} />
            </div>
            <div className="min-w-0 truncate">
              <span className="text-[#a1a1aa] mr-1.5 font-normal">Location:</span>
              <span className={`font-semibold ${location.trim() ? "text-[#f4f4f5]" : "text-[#71717a] italic"}`}>
                {location.trim() ? location : "No location specified"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Card C: Attendance & Scope ────────────────────────────── */}
      <div className="p-4 rounded-xl bg-[#17171b] border border-[#25252b] space-y-2 transition-colors">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#71717a]">
          {isChannel ? "Group Attendance Poll" : "1-on-1 Plan"}
        </span>

        <div className="flex items-start gap-2.5 text-xs text-[#a1a1aa] pt-0.5">
          {isChannel ? (
            <>
              <Users size={15} className="shrink-0 text-[#A78BFA] mt-0.5" />
              <span className="leading-relaxed">
                Shared in{" "}
                <strong className="text-[#f4f4f5]">
                  {conversationName ? `#${conversationName}` : "this channel"}
                </strong>
                . Members can vote on the plan poll:{" "}
                <strong className="text-[#E9D5FF]">I&apos;m in</strong>,{" "}
                <strong className="text-amber-300">Undecided</strong>, or{" "}
                <strong className="text-rose-300">Not coming</strong>.
              </span>
            </>
          ) : (
            <>
              <UserCheck size={15} className="shrink-0 text-[#A78BFA] mt-0.5" />
              <span className="leading-relaxed">
                Private plan between you and{" "}
                <strong className="text-[#f4f4f5]">
                  {conversationName || "this contact"}
                </strong>
                .
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
