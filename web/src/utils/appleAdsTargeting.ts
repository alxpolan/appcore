import type { AppleAdsTargetingDimensionsInput, AppleAdsTargetingDimensionsWire } from "../types";

export interface AgeRangeDraft {
  key: number;
  minAge: string;
  maxAge: string;
}

export interface TargetingDraft {
  age: AgeRangeDraft[];
  gender: ("M" | "F")[];
  country: string;
  adminArea: string;
  locality: string;
  deviceClass: ("IPAD" | "IPHONE")[];
  daypartHours: number[];
  appDownloadersIncluded: string;
  appDownloadersExcluded: string;
}

let nextDraftKey = 1;

export function newAgeRangeDraft(): AgeRangeDraft {
  return { key: nextDraftKey++, minAge: "", maxAge: "" };
}

export function emptyTargetingDraft(): TargetingDraft {
  return {
    age: [],
    gender: [],
    country: "",
    adminArea: "",
    locality: "",
    deviceClass: [],
    daypartHours: [],
    appDownloadersIncluded: "",
    appDownloadersExcluded: "",
  };
}

export function isTargetingDraftEmpty(draft: TargetingDraft): boolean {
  return (
    draft.age.length === 0 &&
    draft.gender.length === 0 &&
    draft.country.trim() === "" &&
    draft.adminArea.trim() === "" &&
    draft.locality.trim() === "" &&
    draft.deviceClass.length === 0 &&
    draft.daypartHours.length === 0 &&
    draft.appDownloadersIncluded.trim() === "" &&
    draft.appDownloadersExcluded.trim() === ""
  );
}

function splitIds(value: string): string[] {
  return value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

export function targetingDraftToInput(draft: TargetingDraft): AppleAdsTargetingDimensionsInput | undefined {
  if (isTargetingDraftEmpty(draft)) return undefined;

  const age = draft.age
    .filter((r) => r.minAge.trim() !== "")
    .map((r) => ({
      minAge: Number(r.minAge),
      ...(r.maxAge.trim() !== "" ? { maxAge: Number(r.maxAge) } : {}),
    }));

  const country = splitIds(draft.country).map((c) => c.toUpperCase());
  const adminArea = splitIds(draft.adminArea);
  const locality = splitIds(draft.locality);
  const appDownloadersIncluded = splitIds(draft.appDownloadersIncluded);
  const appDownloadersExcluded = splitIds(draft.appDownloadersExcluded);

  return {
    ...(age.length > 0 ? { age } : {}),
    ...(draft.gender.length > 0 ? { gender: draft.gender } : {}),
    ...(country.length > 0 ? { country } : {}),
    ...(adminArea.length > 0 ? { adminArea } : {}),
    ...(locality.length > 0 ? { locality } : {}),
    ...(draft.deviceClass.length > 0 ? { deviceClass: draft.deviceClass } : {}),
    ...(draft.daypartHours.length > 0 ? { daypart: draft.daypartHours } : {}),
    ...(appDownloadersIncluded.length > 0 ? { appDownloadersIncluded } : {}),
    ...(appDownloadersExcluded.length > 0 ? { appDownloadersExcluded } : {}),
  };
}

export function targetingWireToDraft(wire: AppleAdsTargetingDimensionsWire | null | undefined): TargetingDraft {
  const draft = emptyTargetingDraft();
  if (!wire) return draft;

  if (wire.age?.included) {
    draft.age = wire.age.included.map((r) => ({
      key: nextDraftKey++,
      minAge: String(r.minAge),
      maxAge: r.maxAge != null ? String(r.maxAge) : "",
    }));
  }

  if (wire.gender?.included) draft.gender = wire.gender.included;
  if (wire.country?.included) draft.country = wire.country.included.join(", ");
  if (wire.adminArea?.included) draft.adminArea = wire.adminArea.included.join(", ");
  if (wire.locality?.included) draft.locality = wire.locality.included.join(", ");
  if (wire.deviceClass?.included) draft.deviceClass = wire.deviceClass.included;
  if (wire.daypart?.userTime?.included) draft.daypartHours = wire.daypart.userTime.included;

  if (wire.appDownloaders) {
    draft.appDownloadersIncluded = (wire.appDownloaders.included ?? []).join(", ");
    draft.appDownloadersExcluded = (wire.appDownloaders.excluded ?? []).join(", ");
  }

  return draft;
}
