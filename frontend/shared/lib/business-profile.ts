import type { BusinessProfileFields, FarmBusiness } from "@/shared/types";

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

/** Copy a farm-business record into the legacy-compatible profile form shape. */
export function businessProfileFromFarmBusiness(
  business: FarmBusiness | null | undefined,
): BusinessProfileFields {
  return {
    company_name: business?.business_name ?? "",
    business_type: business?.business_type ?? "",
    tin_dti_number: business?.tin_dti_number ?? "",
    street: business?.street ?? "",
    barangay: business?.barangay ?? "",
    city_municipality: business?.municipality ?? "",
    province: business?.province ?? "",
    region: business?.region ?? "",
    postal_code: business?.postal_code ?? "",
  };
}

/** Read the legacy-compatible fields returned by the account profile API. */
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
