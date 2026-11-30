"use client";

import { useEffect, useRef, useState } from "react";
import { getPlanParticipants, setPlanResponse } from "@/src/features/Chat/api/planApi";
import { PlanParticipationSummary, PlanResponseStatus } from "@/src/features/Chat/types/plans";

interface PlanParticipationPanelProps {
  planId: string;
  currentUserId?: string;
  responseAllowed: boolean;
  refreshToken: number;
}

const responseOptions: Array<{
  value: PlanResponseStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: "in",
    label: "I'm in",
    activeClass: "border-[#6E53CC] bg-[#6E53CC]/25 text-[#E9D5FF]",
  },
  {
    value: "maybe",
    label: "Undecided",
    activeClass: "border-amber-500/60 bg-amber-500/15 text-amber-200",
  },
  {
    value: "cant_make_it",
    label: "Not coming",
    activeClass: "border-rose-500/50 bg-rose-500/15 text-rose-200",
  },
];

const CACHE_TTL_MS = 60_000;
const STORAGE_PREFIX = "oc:plan-participants:";
const participantsCache = new Map<string, { data: PlanParticipationSummary; timestamp: number }>();
const inFlightRequests = new Map<string, Promise<PlanParticipationSummary>>();

function readCachedSummary(planId: string): { data: PlanParticipationSummary; timestamp: number } | null {
  const mem = participantsCache.get(planId);
  if (mem) return mem;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${planId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data: PlanParticipationSummary; timestamp: number };
    if (parsed?.data) {
      participantsCache.set(planId, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeCachedSummary(planId: string, data: PlanParticipationSummary) {
  const entry = { data, timestamp: Date.now() };
  participantsCache.set(planId, entry);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${planId}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

function fetchParticipantsDeduped(planId: string): Promise<PlanParticipationSummary> {
  const existing = inFlightRequests.get(planId);
  if (existing) return existing;

  const promise = getPlanParticipants(planId)
    .then((result) => {
      writeCachedSummary(planId, result);
      return result;
    })
    .finally(() => {
      inFlightRequests.delete(planId);
    });

  inFlightRequests.set(planId, promise);
  return promise;
}

/** Warm the participants cache in parallel as soon as plans are fetched. */
export function prefetchPlanParticipants(planIds: string[]) {
  for (const id of planIds) {
    const cached = readCachedSummary(id);
    if (!cached || Date.now() - cached.timestamp >= CACHE_TTL_MS) {
      void fetchParticipantsDeduped(id).catch(() => {});
    }
  }
}

function responseLabel(response: PlanResponseStatus | null): string {
  switch (response) {
    case "in": return "I'm in";
    case "maybe": return "Undecided";
    case "cant_make_it": return "Not coming";
    default: return "Not responded";
  }
}

function applyOptimisticResponse(
  current: PlanParticipationSummary,
  userId: string,
  nextResponse: PlanResponseStatus
): PlanParticipationSummary {
  const participants = current.participants.map((participant) =>
    participant.userId === userId
      ? { ...participant, response: nextResponse }
      : participant
  );

  let inCount = 0;
  let maybeCount = 0;
  let cantMakeItCount = 0;
  let pendingResponseCount = 0;

  for (const p of participants) {
    if (p.response === "in") inCount++;
    else if (p.response === "maybe") maybeCount++;
    else if (p.response === "cant_make_it") cantMakeItCount++;
    else pendingResponseCount++;
  }

  return {
    ...current,
    participants,
    inCount,
    maybeCount,
    cantMakeItCount,
    pendingResponseCount,
  };
}

export function PlanParticipationPanel({ planId, currentUserId, responseAllowed, refreshToken }: PlanParticipationPanelProps) {
  const [summary, setSummary] = useState<PlanParticipationSummary | null>(() => {
    return readCachedSummary(planId)?.data ?? null;
  });
  const [loading, setLoading] = useState(() => !readCachedSummary(planId));
  const [error, setError] = useState("");
  const requestSeqRef = useRef(0);
  const confirmedSummaryRef = useRef<PlanParticipationSummary | null>(
    readCachedSummary(planId)?.data ?? null
  );

  useEffect(() => {
    let active = true;
    const cached = readCachedSummary(planId);

    // Hydrate immediately from memory/sessionStorage if available
    if (cached) {
      confirmedSummaryRef.current = cached.data;
      setSummary(cached.data);
      setLoading(false);
      if (Date.now() - cached.timestamp < CACHE_TTL_MS && refreshToken === 0) {
        return;
      }
    } else {
      setLoading(true);
    }

    setError("");
    fetchParticipantsDeduped(planId)
      .then((result) => {
        if (active) {
          confirmedSummaryRef.current = result;
          setSummary(result);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load participants.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [planId, refreshToken]);

  const ownResponse = summary?.participants.find((participant) => participant.userId === currentUserId)?.response ?? null;

  const submitResponse = async (response: PlanResponseStatus) => {
    if (!summary || !currentUserId || response === ownResponse) return;

    const seq = ++requestSeqRef.current;
    const rollbackTarget = confirmedSummaryRef.current ?? summary;
    const optimistic = applyOptimisticResponse(summary, currentUserId, response);

    // Instant optimistic UI update (0ms feedback, WhatsApp-style)
    setError("");
    writeCachedSummary(planId, optimistic);
    setSummary(optimistic);

    try {
      const updated = await setPlanResponse(planId, response);
      if (seq === requestSeqRef.current) {
        confirmedSummaryRef.current = updated;
        writeCachedSummary(planId, updated);
        setSummary(updated);
      }
    } catch (reason) {
      if (seq === requestSeqRef.current) {
        writeCachedSummary(planId, rollbackTarget);
        setSummary(rollbackTarget);
        setError(reason instanceof Error ? reason.message : "Could not update your response.");
      }
    }
  };

  return (
    <div className="mt-3 border-t border-white/10 pt-3" aria-label="Plan participants">
      {loading && !summary && <p className="text-xs text-white/60">Loading participants…</p>}
      {error && <p role="alert" className="mb-2 text-xs text-red-400">{error}</p>}
      {summary && <>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/70" aria-live="polite">
          <span>I&apos;m in: {summary.inCount}</span>
          <span>Undecided: {summary.maybeCount}</span>
          <span>Not coming: {summary.cantMakeItCount}</span>
          <span>Pending: {summary.pendingResponseCount}</span>
        </div>
        {responseAllowed && currentUserId && summary.participants.some((participant) => participant.userId === currentUserId) && <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Attendance poll">
          {responseOptions.map((option) => {
            const isSelected = ownResponse === option.value;
            const count =
              option.value === "in"
                ? summary.inCount
                : option.value === "maybe"
                ? summary.maybeCount
                : summary.cantMakeItCount;
            return (
              <button
                key={option.value}
                type="button"
                disabled={isSelected}
                aria-pressed={isSelected}
                onClick={() => void submitResponse(option.value)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:cursor-default ${
                  isSelected
                    ? option.activeClass
                    : "border-white/15 bg-white/5 text-white/80 hover:border-white/30 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span>{option.label}</span>
                <span className="text-[10px] opacity-75">({count})</span>
              </button>
            );
          })}
        </div>}
        <ul className="mt-3 space-y-1 text-xs text-white/80">
          {summary.participants.map((participant) => <li key={participant.userId} className="flex justify-between gap-3">
            <span>{participant.name}{participant.userId === currentUserId ? " (you)" : ""}</span>
            <span>{responseLabel(participant.response)}</span>
          </li>)}
        </ul>
      </>}
    </div>
  );
}
