import { useState, type KeyboardEvent } from "react";
import { CalendarDays } from "lucide-react";
import {
  formatDay,
  formatSpan,
  fromIsoDay,
  parseSmartDate,
  parseSmartDateRange,
  toIsoDay,
} from "../utils/smartDate";

const fieldCls =
  "h-8 w-full pl-8 pr-2.5 text-[12px] border border-[#eef0f3] dark:border-[#2a2f3d] rounded-xl text-[#111827] dark:text-[#e5e7eb] bg-white dark:bg-[#1c2028] placeholder:text-[#9ca3af] dark:placeholder:text-[#5c6478] focus:outline-none focus:border-[#c4c9d4] dark:focus:border-[#595DD2]";

const popoverCls =
  "absolute left-0 top-full mt-1 z-30 min-w-full whitespace-nowrap rounded-lg border border-[#eef0f3] dark:border-[#2a2f3d] bg-white dark:bg-[#1c2028] px-2.5 py-1.5 text-[11px] shadow-[0_4px_12px_rgba(0,0,0,0.08)]";

const RANGE_EXAMPLES = "e.g. letzte 2 Wochen, last tuesday to today, 1.12.-15.12., November";
const DATE_EXAMPLES = "e.g. heute, letzten Montag, 1.12., next friday";

interface Preview {
  label: string;
  ok: boolean;
}

function SmartField({
  display,
  placeholder,
  className,
  preview,
  onCommit,
  emptyHint,
}: {
  display: string;
  placeholder: string;
  className?: string;
  preview: (text: string) => Preview | null;
  onCommit: (text: string) => boolean;
  emptyHint: string;
}) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const current = focused ? preview(text) : null;

  const commit = () => {
    if (text.trim() !== "") onCommit(text);
    setText("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();

      if (onCommit(text)) {
        setText("");
        e.currentTarget.blur();
      }
    }

    if (e.key === "Escape") {
      setText("");
      e.currentTarget.blur();
    }
  };

  return (
    <div className={`relative ${className ?? "w-[240px]"}`}>
      <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#9ca3af] dark:text-[#5c6478]" />
      <input
        type="text"
        value={focused ? text : display}
        placeholder={focused && display ? display : placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        spellCheck={false}
        autoComplete="off"
        className={fieldCls}
      />
      {focused && (
        <div className={popoverCls}>
          {current ? (
            <span className={current.ok ? "text-[#595DD2] dark:text-[#8b8ff0] font-medium" : "text-red-500"}>
              {current.ok ? `→ ${current.label}` : current.label}
            </span>
          ) : (
            <span className="text-[#9ca3af] dark:text-[#5c6478]">{emptyHint}</span>
          )}
        </div>
      )}
    </div>
  );
}

export function SmartDateRangeInput({
  start,
  end,
  onChange,
  className,
}: {
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
  className?: string;
}) {
  const startDate = fromIsoDay(start);
  const endDate = fromIsoDay(end);
  const display = startDate && endDate ? formatSpan(startDate, endDate) : "";

  return (
    <SmartField
      display={display}
      placeholder="Type a date range…"
      className={className}
      emptyHint={RANGE_EXAMPLES}
      preview={(text) => {
        if (!text.trim()) return null;

        const span = parseSmartDateRange(text);

        return span ? { label: formatSpan(span.start, span.end), ok: true } : { label: "Not understood yet", ok: false };
      }}
      onCommit={(text) => {
        const span = parseSmartDateRange(text);

        if (!span) return false;

        onChange(toIsoDay(span.start), toIsoDay(span.end));

        return true;
      }}
    />
  );
}

export function SmartDateInput({
  value,
  onChange,
  className,
  placeholder = "Type a date…",
  preferFuture = false,
  clearable = false,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  preferFuture?: boolean;
  clearable?: boolean;
}) {
  const date = fromIsoDay(value);
  const clearWords = /^(none|keins?|leer|clear|-|offen|open|laufend|ongoing)$/i;

  return (
    <SmartField
      display={date ? formatDay(date) : ""}
      placeholder={placeholder}
      className={className}
      emptyHint={clearable ? `${DATE_EXAMPLES}, or "none" to clear` : DATE_EXAMPLES}
      preview={(text) => {
        if (!text.trim()) return null;

        if (clearable && clearWords.test(text.trim())) return { label: "No date", ok: true };

        const parsed = parseSmartDate(text, { preferFuture });

        return parsed ? { label: formatDay(parsed), ok: true } : { label: "Not understood yet", ok: false };
      }}
      onCommit={(text) => {
        if (clearable && clearWords.test(text.trim())) {
          onChange("");

          return true;
        }

        const parsed = parseSmartDate(text, { preferFuture });

        if (!parsed) return false;

        onChange(toIsoDay(parsed));

        return true;
      }}
    />
  );
}
