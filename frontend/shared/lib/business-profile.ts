import type { BusinessProfileFields, FarmBusiness } from "@/shared/types";

export const ADDRESS_PROFILE_KEYS = [
  "street",
  "barangay",
  "city_municipality",
  "province",
  "region",
  "postal_code",
] as const satisfies readonly (keyof BusinessProfileFields)[];

export const COMPANY_PROFILE_KEYS = [
  "company_name",
  "business_type",
  "registration_number",
  "tin",
] as const satisfies readonly (keyof BusinessProfileFields)[];

/** Keys match the backend `BusinessProfile::FIELDS` validation rules. */
export const BUSINESS_PROFILE_KEYS = [
  "company_name",
  "farm_name",
  "business_type",
  "registration_number",
  "tin",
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
  const mapped = Object.fromEntries(
    BUSINESS_PROFILE_KEYS.map((key) => [key, user[key] ?? ""]),
  ) as BusinessProfileFields;

  if (!mapped.registration_number && mapped.tin_dti_number) {
    mapped.registration_number = mapped.tin_dti_number;
  }

  return mapped;
}

/** Trim every value so blank inputs are sent as null rather than "". */
export function businessProfilePayload(values: BusinessProfileFields): BusinessProfileFields {
  const payload = Object.fromEntries(
    BUSINESS_PROFILE_KEYS.map((key) => [key, values[key]?.trim() || null]),
  ) as BusinessProfileFields;

  if (payload.registration_number && !payload.tin_dti_number) {
    payload.tin_dti_number = payload.registration_number;
  }

  return payload;
}

/** Extract only the structured address fields (for Buyer and Farmer / Seller). */
export function addressOnlyPayload(values: BusinessProfileFields): BusinessProfileFields {
  return Object.fromEntries(
    ADDRESS_PROFILE_KEYS.map((key) => [key, values[key]?.trim() || null]),
  ) as BusinessProfileFields;
}

export function hasBusinessProfile(values: BusinessProfileFields): boolean {
  return BUSINESS_PROFILE_KEYS.some((key) => Boolean(values[key]?.trim()));
}

export function isAddressComplete(values: BusinessProfileFields): boolean {
  return ADDRESS_PROFILE_KEYS.every((key) => Boolean(values[key]?.trim()));
}

export function isBusinessOwnerProfileComplete(values: BusinessProfileFields): boolean {
  const hasRegNumber = Boolean(values.registration_number?.trim() || values.tin_dti_number?.trim());
  return (
    isAddressComplete(values) &&
    Boolean(values.company_name?.trim()) &&
    Boolean(values.business_type?.trim()) &&
    hasRegNumber &&
    Boolean(values.tin?.trim())
  );
}

/** Backward-compatible alias used by existing profile/admin screens. */
export function isBusinessProfileComplete(values: BusinessProfileFields): boolean {
  return isBusinessOwnerProfileComplete(values);
}