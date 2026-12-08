import { fail } from "./utils/ads-validation";
import type { AppleAdsTargetingDimensionsInput } from "./apple-ads-types";

function nonEmpty<T>(values: T[] | undefined): T[] | undefined {
  return values && values.length > 0 ? values : undefined;
}

export function buildAppleAdsTargetingDimensions(input: AppleAdsTargetingDimensionsInput): Record<string, unknown> {
  const age = nonEmpty(input.age);
  const gender = nonEmpty(input.gender);
  const country = nonEmpty(input.country);
  const adminArea = nonEmpty(input.adminArea);
  const locality = nonEmpty(input.locality);
  const deviceClass = nonEmpty(input.deviceClass);
  const daypart = nonEmpty(input.daypart);
  const hasAppDownloaders = input.appDownloadersIncluded != null || input.appDownloadersExcluded != null;

  if (age) {
    for (const range of age) {
      if (!Number.isInteger(range.minAge) || range.minAge < 18) {
        fail("targetingDimensions.age[].minAge must be an integer of 18 or more");
      }

      if (range.maxAge != null && (!Number.isInteger(range.maxAge) || range.maxAge < range.minAge)) {
        fail("targetingDimensions.age[].maxAge must be an integer greater than or equal to minAge");
      }
    }
  }

  if (country) {
    if (country.length > 1) fail("targetingDimensions.country supports only a single country code");
    if (!/^[A-Z]{2}$/i.test(country[0])) fail("targetingDimensions.country must be a two-letter code like US");
  }

  if (adminArea) {
    for (const id of adminArea) {
      if (!/^[A-Z]{2}\|.+$/i.test(id)) {
        fail('targetingDimensions.adminArea entries must look like "US|CA" — look up the ID with the Apple geo search endpoint first');
      }
    }
  }

  if (locality) {
    for (const id of locality) {
      if (!/^[A-Z]{2}\|[^|]+\|.+$/i.test(id)) {
        fail(
          'targetingDimensions.locality entries must look like "US|CA|San Francisco" — look up the ID with the Apple geo search endpoint first',
        );
      }
    }
  }

  if (daypart) {
    for (const hour of daypart) {
      if (!Number.isInteger(hour) || hour < 0 || hour > 167) {
        fail("targetingDimensions.daypart hours must be integers from 0 to 167 (0 = Sunday 12AM)");
      }
    }
  }

  return {
    age: age ? { included: age.map((r) => (r.maxAge != null ? { minAge: r.minAge, maxAge: r.maxAge } : { minAge: r.minAge })) } : null,
    gender: gender ? { included: gender } : null,
    country: country ? { included: country.map((c) => c.toUpperCase()) } : null,
    adminArea: adminArea ? { included: adminArea } : null,
    locality: locality ? { included: locality } : null,
    deviceClass: deviceClass ? { included: deviceClass } : null,
    daypart: daypart ? { userTime: { included: daypart } } : null,
    appDownloaders: hasAppDownloaders
      ? { included: input.appDownloadersIncluded ?? [], excluded: input.appDownloadersExcluded ?? [] }
      : null,
  };
}
