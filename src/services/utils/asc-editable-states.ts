export const EDITABLE_APP_VERSION_STATES = new Set([
  "PREPARE_FOR_SUBMISSION",
  "DEVELOPER_REJECTED",
  "REJECTED",
  "METADATA_REJECTED",
  "WAITING_FOR_REVIEW",
  "PENDING_DEVELOPER_RELEASE",
]);

export function isEditableAppVersionState(state: string | null | undefined): boolean {
  return !!state && EDITABLE_APP_VERSION_STATES.has(state);
}
