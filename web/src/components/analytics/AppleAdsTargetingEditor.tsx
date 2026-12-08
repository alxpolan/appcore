import { Plus, X } from "lucide-react";
import { borderDefault, btnSecSm, inputCls, textMuted, textPrimary, textSecondary } from "../../styles";
import { newAgeRangeDraft, type TargetingDraft } from "../../utils/appleAdsTargeting";

interface Props {
  value: TargetingDraft;
  onChange: (next: TargetingDraft) => void;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const toggleBtn = (active: boolean) =>
  `px-3 py-[6px] rounded-lg text-[12px] font-medium border transition-all ${
    active
      ? "border-[#595DD2] text-[#595DD2] bg-[#595DD2]/5"
      : `${borderDefault} ${textMuted} hover:text-[#6b7280] dark:hover:text-[#8b93a5]`
  }`;

const sectionLabel = `text-[12px] font-semibold ${textPrimary} mb-2`;
const sectionHint = `text-[11px] ${textMuted} mb-2`;

export default function AppleAdsTargetingEditor({ value, onChange }: Props) {
  const patch = (p: Partial<TargetingDraft>) => onChange({ ...value, ...p });

  const toggleIn = <T,>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const toggleHour = (hour: number) => patch({ daypartHours: toggleIn(value.daypartHours, hour) });

  return (
    <div className="space-y-5">
      <div>
        <div className={sectionLabel}>Demographics</div>
        <div className="flex items-center gap-2 mb-2">
          <span className={`text-[12px] ${textSecondary} w-16`}>Gender</span>
          {(["M", "F"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => patch({ gender: toggleIn(value.gender, g) })}
              className={toggleBtn(value.gender.includes(g))}
            >
              {g === "M" ? "Male" : "Female"}
            </button>
          ))}
          <span className={`text-[11px] ${textMuted}`}>{value.gender.length === 0 ? "— everyone" : ""}</span>
        </div>
        <div className="space-y-1.5">
          {value.age.map((r) => (
            <div key={r.key} className="flex items-center gap-2">
              <span className={`text-[12px] ${textSecondary} w-16`}>Age</span>
              <input
                className={`${inputCls} w-20`}
                inputMode="numeric"
                placeholder="Min"
                value={r.minAge}
                onChange={(e) =>
                  patch({ age: value.age.map((x) => (x.key === r.key ? { ...x, minAge: e.target.value } : x)) })
                }
              />
              <span className={`text-[12px] ${textMuted}`}>–</span>
              <input
                className={`${inputCls} w-20`}
                inputMode="numeric"
                placeholder="Max"
                value={r.maxAge}
                onChange={(e) =>
                  patch({ age: value.age.map((x) => (x.key === r.key ? { ...x, maxAge: e.target.value } : x)) })
                }
              />
              <button
                type="button"
                onClick={() => patch({ age: value.age.filter((x) => x.key !== r.key) })}
                aria-label="Remove age range"
                className={`w-7 h-7 flex items-center justify-center rounded-lg ${textMuted} hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => patch({ age: [...value.age, newAgeRangeDraft()] })} className={btnSecSm}>
            <Plus className="w-3.5 h-3.5" /> Age range
          </button>
        </div>
      </div>

      <div>
        <div className={sectionLabel}>Devices</div>
        <div className="flex items-center gap-2">
          {(["IPHONE", "IPAD"] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => patch({ deviceClass: toggleIn(value.deviceClass, d) })}
              className={toggleBtn(value.deviceClass.includes(d))}
            >
              {d === "IPHONE" ? "iPhone" : "iPad"}
            </button>
          ))}
          <span className={`text-[11px] ${textMuted}`}>{value.deviceClass.length === 0 ? "— every device" : ""}</span>
        </div>
      </div>

      <div>
        <div className={sectionLabel}>Locations</div>
        <div className={sectionHint}>
          Country is a single two-letter code. Admin area / locality need Apple's location IDs (format
          "US|CA" / "US|CA|San Francisco").
        </div>
        <div className="grid grid-cols-3 gap-2">
          <input
            className={inputCls}
            placeholder="Country, e.g. US"
            value={value.country}
            onChange={(e) => patch({ country: e.target.value.toUpperCase() })}
          />
          <input
            className={inputCls}
            placeholder="Admin areas, e.g. US|CA"
            value={value.adminArea}
            onChange={(e) => patch({ adminArea: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Localities, e.g. US|CA|San Francisco"
            value={value.locality}
            onChange={(e) => patch({ locality: e.target.value })}
          />
        </div>
      </div>

      <div>
        <div className={sectionLabel}>Customer type</div>
        <div className={sectionHint}>adamIds of apps you own, comma-separated. Excluded can only be this campaign's own app.</div>
        <div className="grid grid-cols-2 gap-2">
          <input
            className={inputCls}
            placeholder="Target downloaders of…"
            value={value.appDownloadersIncluded}
            onChange={(e) => patch({ appDownloadersIncluded: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Exclude downloaders of…"
            value={value.appDownloadersExcluded}
            onChange={(e) => patch({ appDownloadersExcluded: e.target.value })}
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <div className={sectionLabel}>Scheduling</div>
          <div className="flex gap-2 mb-2">
            <button type="button" onClick={() => patch({ daypartHours: Array.from({ length: 168 }, (_, i) => i) })} className={btnSecSm}>
              All hours
            </button>
            <button type="button" onClick={() => patch({ daypartHours: [] })} className={btnSecSm}>
              Clear
            </button>
          </div>
        </div>
        <div className={sectionHint}>Click hours to run ads only during those times of the week. Empty = all hours.</div>
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-[2px]">
            <tbody>
              {DAYS.map((day, dayIndex) => (
                <tr key={day}>
                  <td className={`text-[11px] ${textMuted} pr-2 text-right whitespace-nowrap`}>{day}</td>
                  {Array.from({ length: 24 }, (_, hour) => dayIndex * 24 + hour).map((slot) => (
                    <td key={slot}>
                      <button
                        type="button"
                        title={`${day} ${slot % 24}:00`}
                        onClick={() => toggleHour(slot)}
                        className={`w-4 h-4 rounded-[3px] ${
                          value.daypartHours.includes(slot) ? "bg-[#595DD2]" : "bg-[#f3f4f6] dark:bg-[#252b38]"
                        }`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
