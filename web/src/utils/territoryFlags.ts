import { ALPHA3_TO_ALPHA2 } from "../../../src/services/utils/territory-codes";

export function alpha2FromTerritory(territory: string | null | undefined): string | null {
  if (!territory) return null;

  return ALPHA3_TO_ALPHA2[territory.toUpperCase()] ?? null;
}

export function territoryFlagSrc(territory: string | null | undefined): string | null {
  if (!territory) return null;
  const alpha2 = ALPHA3_TO_ALPHA2[territory.toUpperCase()];
  return alpha2 ? `/country-flags/${alpha2.toLowerCase()}.svg` : null;
}

const territoryNames = new Intl.DisplayNames(["en"], { type: "region" });

export function territoryName(territory: string | null | undefined): string {
  if (!territory) return "—";
  const alpha2 = ALPHA3_TO_ALPHA2[territory.toUpperCase()] ?? territory;

  try {
    return territoryNames.of(alpha2) ?? territory;
  } catch {
    return territory;
  }
}
