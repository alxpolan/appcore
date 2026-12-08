import { getEffectiveFramed, getStudioWorkspace, saveStudioWorkspaceDraft, studioBasename, type StudioStyle } from "../../../services/screenshot-studio";

export async function applyShotStylePatch(
  jobId: string,
  basename: string,
  locales: string[] | undefined,
  mutate: (current: Partial<StudioStyle>) => Partial<StudioStyle>,
  userId: string,
) {
  const data = await getStudioWorkspace(jobId);
  const effective = await getEffectiveFramed(jobId);

  const available = Object.keys(effective.framedByLocale).filter((locale) =>
    (effective.framedByLocale[locale] ?? []).some((url) => studioBasename(url) === basename),
  );

  if (available.length === 0) throw new Error(`No screenshot "${basename}" found in any locale for job ${jobId}.`);

  if (locales?.some((locale) => !available.includes(locale))) {
    throw new Error(`Requested locales must contain screenshot "${basename}". Available: ${available.join(", ")}.`);
  }
  const targetLocales = locales ?? available;

  if (targetLocales.length === 0) throw new Error(`None of the requested locales have screenshot "${basename}".`);

  for (const entry of data.locales) {
    if (!targetLocales.includes(entry.locale)) continue;
    const styles = { ...entry.styles };
    const patched = mutate(styles[basename] ?? {});
    if (Object.keys(patched).length > 0) styles[basename] = patched;
    else delete styles[basename];
    entry.styles = styles;
  }
  const result = await saveStudioWorkspaceDraft(data, userId);

  return { result, targetLocales };
}
