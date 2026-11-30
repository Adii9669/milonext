"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, Clock3, X } from "lucide-react";

type Period = "AM" | "PM";

interface TimeParts {
  hour: number;
  minute: number;
  period: Period;
}

interface PickerPosition {
  top: number;
  left: number;
  width: number;
}

interface TimeWheelColumnProps {
  id: string;
  label: string;
  values: readonly number[];
  value: number;
  onChange: (value: number) => void;
}

interface PeriodWheelProps {
  id: string;
  value: Period;
  onChange: (value: Period) => void;
}

interface TimeWheelPickerProps {
  id: string;
  label: string;
  /** 24-hour "HH:mm", or "" when empty */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  optional?: boolean;
  disabled?: boolean;
  /** Earliest allowed time as "HH:mm", e.g. the current time when the date is today */
  minTime?: string;
  error?: string | null;
}

const ROW_HEIGHT = 36;
const SCROLL_IDLE_MS = 150;
const NOTCH_DELTA = 50; // a mouse wheel notch is at least this large
const TRACKPAD_STEP = 30; // trackpad pixels needed to move one row
const SWIPE_DISTANCE = 12;
const VIEWPORT_GAP = 12;
const HOUR_VALUES = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTE_VALUES = Array.from({ length: 60 }, (_, index) => index);
const PERIODS = ["AM", "PM"] as const;
const FORMAT_ERROR = "Enter a time like 9:30 PM or 21:30.";

const arrowClass =
  "flex h-7 w-full cursor-pointer items-center justify-center rounded-md text-[#a1a1aa] transition-colors hover:bg-[#25252e] hover:text-[#f4f4f5] active:scale-95";
const bandClass =
  "pointer-events-none absolute inset-x-0 top-[72px] h-9 rounded-lg border-y border-[#4a3d85] bg-[#6E53CC]/20";

const pad = (n: number) => String(n).padStart(2, "0");

function parseTime(value: string): TimeParts | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return null;
  const hour24 = Number(match[1]);
  return {
    hour: hour24 % 12 || 12,
    minute: Number(match[2]),
    period: hour24 >= 12 ? "PM" : "AM",
  };
}

function formatTime({ hour, minute, period }: TimeParts): string {
  const hour24 = (hour % 12) + (period === "PM" ? 12 : 0);
  return `${pad(hour24)}:${pad(minute)}`;
}

function formatDisplayTime({ hour, minute, period }: TimeParts): string {
  return `${pad(hour)}:${pad(minute)} ${period}`;
}

/** Accepts "9:30 pm", "930p", "9pm", "21:30", "0930". */
function parseEnteredTime(input: string): TimeParts | null {
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?\s*(?:([ap])\.?(?:m\.?)?)?$/i.exec(input.trim());
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const suffix = match[3]?.toLowerCase();
  if (minute > 59) return null;
  if (match[2] === undefined && !suffix) return null; // a bare "9" is ambiguous

  if (suffix) {
    if (hour < 1 || hour > 12) return null;
    return { hour, minute, period: suffix === "p" ? "PM" : "AM" };
  }
  if (hour > 23) return null;
  return { hour: hour % 12 || 12, minute, period: hour >= 12 ? "PM" : "AM" };
}

function TimeWheelColumn({ id, label, values, value, onChange }: TimeWheelColumnProps) {
  const count = values.length;
  // The list repeats so it can loop; short lists need more copies for long flings.
  const cycles = count <= 12 ? 9 : 5;
  const middleStart = Math.floor(cycles / 2) * count;
  const total = count * cycles;
  const wheelRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(
    () => middleStart + Math.max(0, values.indexOf(value)),
  );
  const activeRef = useRef(activeIndex);
  const targetRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Position the wheel once, when it mounts.
  useLayoutEffect(() => {
    if (wheelRef.current) wheelRef.current.scrollTop = activeRef.current * ROW_HEIGHT;
    return () => clearTimeout(idleTimerRef.current);
  }, []);

  function select(index: number) {
    if (index === activeRef.current || index < 0 || index >= total) return;
    activeRef.current = index;
    setActiveIndex(index);
    onChange(values[index % count]);
  }

  // Runs only after scrolling stops, so it never interrupts a scroll in progress.
  function settle() {
    const wheel = wheelRef.current;
    if (!wheel) return;
    targetRef.current = null;
    const index = Math.round(wheel.scrollTop / ROW_HEIGHT);
    select(index);

    const middle = middleStart + (index % count);
    if (middle !== index) {
      activeRef.current = middle;
      setActiveIndex(middle);
      wheel.scrollTop = middle * ROW_HEIGHT;
    }
  }

  function handleScroll() {
    const wheel = wheelRef.current;
    if (!wheel) return;
    select(Math.round(wheel.scrollTop / ROW_HEIGHT));
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(settle, SCROLL_IDLE_MS);
  }

  const scrollToIndex = useCallback(
    (index: number) => {
      const wheel = wheelRef.current;
      if (!wheel) return;
      const next = Math.max(0, Math.min(total - 1, index));
      targetRef.current = next;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      wheel.scrollTo({ top: next * ROW_HEIGHT, behavior: reduceMotion ? "auto" : "smooth" });
    },
    [total],
  );

  // Step from the pending target, not the mid-animation position, so fast input is not lost.
  const stepBy = useCallback(
    (delta: number) => {
      const wheel = wheelRef.current;
      if (!wheel) return;
      let next = (targetRef.current ?? Math.round(wheel.scrollTop / ROW_HEIGHT)) + delta;
      // Close to an end: jump to the identical row in the middle copy before moving on.
      if (next < count || next >= total - count) {
        const shift = middleStart + (((next % count) + count) % count) - next;
        wheel.scrollTop += shift * ROW_HEIGHT;
        next += shift;
      }
      scrollToIndex(next);
    },
    [count, middleStart, scrollToIndex, total],
  );

  // React's onWheel is passive, so preventDefault() only works on a native listener.
  useEffect(() => {
    const wheel = wheelRef.current;
    if (!wheel) return;
    let accumulated = 0;

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      if (event.deltaY === 0) return;

      if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || Math.abs(event.deltaY) >= NOTCH_DELTA) {
        accumulated = 0;
        stepBy(Math.sign(event.deltaY));
        return;
      }

      accumulated += event.deltaY;
      if (Math.abs(accumulated) >= TRACKPAD_STEP) {
        stepBy(Math.sign(accumulated));
        accumulated = 0;
      }
    }

    wheel.addEventListener("wheel", handleWheel, { passive: false });
    return () => wheel.removeEventListener("wheel", handleWheel);
  }, [stepBy]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };
    const delta = steps[event.key];
    if (!delta) return;
    event.preventDefault();
    stepBy(delta);
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col items-center">
      <button
        type="button"
        tabIndex={-1}
        onClick={() => stepBy(-1)}
        aria-label={`Previous ${label.toLowerCase()}`}
        className={`mb-1 ${arrowClass}`}
      >
        <ChevronUp size={16} aria-hidden="true" />
      </button>

      <div className="relative w-full">
        {/* Painted first, so the selected number stays on top of it */}
        <div aria-hidden="true" className={bandClass} />
        <div
          ref={wheelRef}
          role="listbox"
          aria-label={label}
          aria-activedescendant={`${id}-${label}-${activeIndex}`}
          tabIndex={0}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          className="relative h-[180px] snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg py-[72px] [mask-image:linear-gradient(transparent,black_25%,black_75%,transparent)] [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E53CC] [&::-webkit-scrollbar]:hidden"
        >
          {Array.from({ length: total }, (_, index) => {
            const selected = index === activeIndex;
            return (
              <div
                id={`${id}-${label}-${index}`}
                key={index}
                role="option"
                aria-selected={selected}
                onClick={() => scrollToIndex(index)}
                className={`flex h-9 cursor-pointer snap-center items-center justify-center tabular-nums ${
                  selected ? "text-base font-semibold text-[#f4f4f5]" : "text-sm text-[#a1a1aa]"
                }`}
              >
                {pad(values[index % count])}
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        tabIndex={-1}
        onClick={() => stepBy(1)}
        aria-label={`Next ${label.toLowerCase()}`}
        className={`mt-1 ${arrowClass}`}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function PeriodWheel({ id, value, onChange }: PeriodWheelProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const startYRef = useRef<number | null>(null);
  const swipedRef = useRef(false);
  const onChangeRef = useRef(onChange);

  useLayoutEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      if (event.deltaY !== 0) onChangeRef.current(event.deltaY > 0 ? "PM" : "AM");
    }

    list.addEventListener("wheel", handleWheel, { passive: false });
    return () => list.removeEventListener("wheel", handleWheel);
  }, []);

  return (
    <div className="flex w-14 shrink-0 flex-col items-center">
      <button
        type="button"
        tabIndex={-1}
        onClick={() => onChange("AM")}
        aria-label="Select AM"
        className={`mb-1 ${arrowClass}`}
      >
        <ChevronUp size={16} aria-hidden="true" />
      </button>

      <div
        ref={listRef}
        role="listbox"
        aria-label="AM or PM"
        aria-activedescendant={`${id}-period-${value}`}
        tabIndex={0}
        onPointerDown={(event) => {
          swipedRef.current = false;
          startYRef.current = event.clientY;
        }}
        onPointerUp={(event) => {
          if (startYRef.current === null) return;
          const distance = event.clientY - startYRef.current;
          startYRef.current = null;
          if (Math.abs(distance) < SWIPE_DISTANCE) return;
          swipedRef.current = true;
          // Same direction as the number wheels: swiping up moves to the next item.
          onChange(distance < 0 ? "PM" : "AM");
        }}
        onPointerCancel={() => {
          startYRef.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          onChange(event.key === "ArrowDown" ? "PM" : "AM");
        }}
        className="relative h-[180px] w-full touch-none select-none overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E53CC]"
      >
        <div aria-hidden="true" className={bandClass} />
        {PERIODS.map((period) => {
          const selected = value === period;
          return (
            <button
              id={`${id}-period-${period}`}
              key={period}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={selected}
              onClick={() => {
                if (swipedRef.current) {
                  swipedRef.current = false;
                  return;
                }
                onChange(period);
              }}
              style={{ top: selected ? 72 : period === "AM" ? 36 : 108 }}
              className={`absolute left-0 flex h-9 w-full cursor-pointer items-center justify-center transition-[top,color] duration-150 motion-reduce:transition-none ${
                selected ? "text-sm font-semibold text-[#f4f4f5]" : "text-xs text-[#a1a1aa]"
              }`}
            >
              {period}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        tabIndex={-1}
        onClick={() => onChange("PM")}
        aria-label="Select PM"
        className={`mt-1 ${arrowClass}`}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export function TimeWheelPicker({
  id,
  label,
  value,
  onChange,
  required = false,
  optional = false,
  disabled = false,
  minTime,
  error,
}: TimeWheelPickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<TimeParts>({ hour: 12, minute: 0, period: "PM" });
  // null = show the saved value; a string = what the user is typing
  const [text, setText] = useState<string | null>(null);
  const [inputError, setInputError] = useState("");
  const [position, setPosition] = useState<PickerPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const focusWheelRef = useRef(false);

  const selected = parseTime(value);
  const inputValue = text ?? (selected ? formatDisplayTime(selected) : "");

  const minParts = minTime ? parseTime(minTime) : null;
  const minError = minParts ? `Choose ${formatDisplayTime(minParts)} or later.` : "";
  const isTooEarly = (time: string) => Boolean(minParts && minTime && time < minTime);
  const draftTooEarly = isTooEarly(formatTime(draft));
  const message = inputError || (value && isTooEarly(value) ? minError : "") || error || "";

  // A new value from the parent replaces any half-typed text.
  useEffect(() => {
    if (!value) return;
    setText(null);
    setInputError("");
  }, [value]);

  // Measure the real popup, then place it below the input, above it, or clamped on screen.
  useLayoutEffect(() => {
    if (!open) return;

    function updatePosition() {
      const anchor = inputRef.current?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!anchor || !popup) return;

      const width = Math.min(Math.max(anchor.width, 300), window.innerWidth - VIEWPORT_GAP * 2);
      const height = popup.offsetHeight;
      const left = Math.max(
        VIEWPORT_GAP,
        Math.min(anchor.left, window.innerWidth - width - VIEWPORT_GAP),
      );
      const below = anchor.bottom + 8;
      const above = anchor.top - height - 8;
      const maxTop = window.innerHeight - height - VIEWPORT_GAP;
      const top =
        below <= maxTop
          ? below
          : above >= VIEWPORT_GAP
            ? above
            : Math.max(VIEWPORT_GAP, maxTop);

      setPosition((prev) =>
        prev && prev.top === top && prev.left === left && prev.width === width
          ? prev
          : { top, left, width },
      );
    }

    function handleScroll(event: Event) {
      // Scrolling inside the wheels must not reposition the popup.
      if (event.target instanceof Node && popupRef.current?.contains(event.target)) return;
      updatePosition();
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !popupRef.current?.contains(target)) {
        setOpen(false);
      }
    }

    // Capture phase, so Escape closes only the picker and not a parent modal.
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      inputRef.current?.focus();
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("keydown", handleEscape, true);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("keydown", handleEscape, true);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  // Move keyboard focus into the popup once it is visible.
  useEffect(() => {
    if (!open || !position || !focusWheelRef.current) return;
    focusWheelRef.current = false;
    popupRef.current?.querySelector<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true });
  }, [open, position]);

  function showPicker(focusWheel: boolean) {
    if (disabled) return;
    focusWheelRef.current = focusWheel;
    if (open) return;
    const typed = text ? parseEnteredTime(text) : null;
    setDraft(typed ?? selected ?? minParts ?? { hour: 12, minute: 0, period: "PM" });
    setPosition(null);
    setOpen(true);
  }

  function closePicker() {
    setOpen(false);
    inputRef.current?.focus();
  }

  function save(next: string) {
    setText(null);
    setInputError("");
    if (next !== value) onChange(next);
  }

  // Called on blur and Enter, never on each keystroke.
  function commitText() {
    if (text === null) return;
    if (!text.trim()) {
      save("");
      return;
    }
    const parsed = parseEnteredTime(text);
    const next = parsed ? formatTime(parsed) : "";
    if (!next || isTooEarly(next)) {
      setInputError(next ? minError : FORMAT_ERROR);
      if (value) onChange(""); // never leave a stale value behind invalid text
      return;
    }
    save(next);
  }

  function confirmDraft() {
    if (draftTooEarly) return;
    save(formatTime(draft));
    closePicker();
  }

  function handlePopupKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (event.key === "Enter" && target.getAttribute("role") === "listbox") {
      event.preventDefault();
      confirmDraft();
      return;
    }
    if (event.key !== "Tab") return;

    // Keep Tab inside the popup while it is open.
    const items = Array.from(
      popupRef.current?.querySelectorAll<HTMLElement>(
        '[tabindex="0"], button:not([tabindex="-1"]):not(:disabled)',
      ) ?? [],
    );
    if (items.length === 0) return;
    const edge = event.shiftKey ? items[0] : items[items.length - 1];
    if (target === edge) {
      event.preventDefault();
      items[event.shiftKey ? items.length - 1 : 0].focus();
    }
  }

  const messageId = `${id}-error`;

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1 space-y-1.5">
      <label htmlFor={id} className="flex items-center gap-1 text-xs font-semibold text-[#f4f4f5]">
        <span>{label}</span>
        {required && <span className="text-red-400" aria-hidden="true">*</span>}
        {optional && <span className="font-normal text-[#8b8b94]">(optional)</span>}
      </label>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            ref={inputRef}
            id={id}
            type="text"
            autoComplete="off"
            maxLength={12}
            disabled={disabled}
            placeholder="Choose or type a time"
            value={inputValue}
            aria-required={required}
            aria-invalid={Boolean(message)}
            aria-describedby={message ? messageId : undefined}
            onClick={() => showPicker(false)}
            onChange={(event) => {
              setText(event.target.value);
              setInputError("");
              setOpen(false);
            }}
            onBlur={commitText}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitText();
                setOpen(false);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                if (open) popupRef.current?.querySelector<HTMLElement>('[role="listbox"]')?.focus();
                else showPicker(true);
              } else if (event.key === "Tab") {
                setOpen(false);
              }
            }}
            className={`h-11 w-full rounded-lg border bg-[#18181c] pl-10 pr-10 text-sm text-[#f4f4f5] transition-colors placeholder:text-[#8b8b94] focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              message
                ? "border-red-500/60 focus:ring-red-500/40"
                : open
                  ? "border-[#6E53CC] ring-2 ring-[#6E53CC]/30"
                  : "border-[#2a2a32] hover:border-[#454550] focus:ring-[#6E53CC]/50"
            }`}
          />
          <Clock3
            size={16}
            className={`pointer-events-none absolute left-3.5 top-3.5 ${selected ? "text-[#a78bfa]" : "text-[#8b8b94]"}`}
            aria-hidden="true"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => (open ? setOpen(false) : showPicker(true))}
            className="absolute right-1 top-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-[#8b8b94] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E53CC] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={`${open ? "Close" : "Open"} ${label.toLowerCase()} picker`}
            aria-haspopup="dialog"
            aria-expanded={open}
          >
            <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        </div>

        {optional && !disabled && inputValue && (
          <button
            type="button"
            onClick={() => {
              save("");
              setOpen(false);
              inputRef.current?.focus();
            }}
            className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#2a2a32] text-[#a1a1aa] hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
            aria-label={`Clear ${label.toLowerCase()}`}
            title={`Clear ${label.toLowerCase()}`}
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label={`Choose ${label.toLowerCase()}`}
            onKeyDown={handlePopupKeyDown}
            style={{
              position: "fixed",
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              width: position?.width ?? 300,
              visibility: position ? "visible" : "hidden",
            }}
            className="z-[100] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-xl border border-[#34343d] bg-[#17171b] p-3 text-[#f4f4f5] shadow-[0_18px_50px_rgba(0,0,0,0.65)]"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-[#a1a1aa]">Set time</span>
              <span className="text-xs font-semibold tabular-nums text-[#a78bfa]">
                {formatDisplayTime(draft)}
              </span>
            </div>
            <div className="flex items-center gap-1.5" role="group" aria-label="Time">
              <TimeWheelColumn
                id={id}
                label="Hour"
                values={HOUR_VALUES}
                value={draft.hour}
                onChange={(hour) => setDraft((d) => ({ ...d, hour }))}
              />
              <span className="text-sm font-semibold text-[#8b8b94]" aria-hidden="true">:</span>
              <TimeWheelColumn
                id={id}
                label="Minute"
                values={MINUTE_VALUES}
                value={draft.minute}
                onChange={(minute) => setDraft((d) => ({ ...d, minute }))}
              />
              <PeriodWheel
                id={id}
                value={draft.period}
                onChange={(period) => setDraft((d) => ({ ...d, period }))}
              />
            </div>
            {draftTooEarly && (
              <p role="status" className="mt-2 text-xs text-red-400">{minError}</p>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={closePicker}
                className="h-9 cursor-pointer rounded-lg border border-[#34343d] px-4 text-xs font-medium hover:bg-[#25252e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E53CC]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDraft}
                disabled={draftTooEarly}
                className="h-9 cursor-pointer rounded-lg bg-[#6E53CC] px-5 text-xs font-semibold text-white hover:bg-[#7c62d6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Done
              </button>
            </div>
          </div>,
          document.body,
        )}

      {message && <p id={messageId} role="alert" className="text-xs text-red-400">{message}</p>}
    </div>
  );
}

export const PlanTimePicker = TimeWheelPicker;