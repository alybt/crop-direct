import type { BusinessProfileFields } from "@/shared/types";

/** Keys match the backend `BusinessProfile::FIELDS` validation rules. */
export const BUSINESS_PROFILE_KEYS = [
  "company_name",
  "business_type",
  "tin_dti_number",
  "street",
  "barangay",
  "city_municipality",
  "province",
  "region",
  "postal_code",
] as const satisfies readonly (keyof BusinessProfileFields)[];

/** Copy a user's stored fields into form state (empty strings for blanks). */
export function businessProfileFromUser(user: BusinessProfileFields): BusinessProfileFields {
  return Object.fromEntries(
    BUSINESS_PROFILE_KEYS.map((key) => [key, user[key] ?? ""]),
  ) as BusinessProfileFields;
}

/** Trim every value so blank inputs are sent as null rather than "". */
export function businessProfilePayload(values: BusinessProfileFields): BusinessProfileFields {
  return Object.fromEntries(
    BUSINESS_PROFILE_KEYS.map((key) => [key, values[key]?.trim() || null]),
  ) as BusinessProfileFields;
}

export function hasBusinessProfile(values: BusinessProfileFields): boolean {
  return BUSINESS_PROFILE_KEYS.some((key) => Boolean(values[key]?.trim()));
}

export function isBusinessProfileComplete(values: BusinessProfileFields): boolean {
  return BUSINESS_PROFILE_KEYS.every((key) => Boolean(values[key]?.trim()));
}
