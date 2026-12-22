export type CustomerLifecycle = "subscriber" | "trial" | "churned" | "trial_ended" | "one_time" | "free";

export const LIFECYCLE_ORDER: CustomerLifecycle[] = ["subscriber", "trial", "churned", "trial_ended", "one_time", "free"];

const LIFECYCLE_META: Record<CustomerLifecycle, { label: string; dot: string; chip: string }> = {
  subscriber: {
    label: "Subscriber",
    dot: "bg-[#10b981]",
    chip: "bg-emerald-50 text-slate-800 dark:bg-[#203c30] dark:text-white",
  },
  trial: {
    label: "In trial",
    dot: "bg-[#f97316]",
    chip: "bg-orange-50 text-slate-800 dark:bg-[#3d2a1e] dark:text-white",
  },
  churned: {
    label: "Churned",
    dot: "bg-[#ef4444]",
    chip: "bg-red-50 text-slate-800 dark:bg-[#3c2427] dark:text-white",
  },
  trial_ended: {
    label: "Trial ended",
    dot: "bg-[#f43f5e]",
    chip: "bg-rose-50 text-slate-800 dark:bg-[#3c2430] dark:text-white",
  },
  one_time: {
    label: "One-time buyer",
    dot: "bg-[#637bf1]",
    chip: "bg-indigo-50 text-slate-800 dark:bg-[#2c3041] dark:text-white",
  },
  free: {
    label: "Never paid",
    dot: "bg-slate-400",
    chip: "bg-slate-100 text-slate-600 dark:bg-[#2a2f3d] dark:text-[#a6aec0]",
  },
};

export function lifecycleLabel(lifecycle: CustomerLifecycle): string {
  return LIFECYCLE_META[lifecycle].label;
}

export function LifecycleBadge({ lifecycle }: { lifecycle: CustomerLifecycle }) {
  const meta = LIFECYCLE_META[lifecycle];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${meta.chip}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}
