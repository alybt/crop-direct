import type { PersonalAddressFields } from "@/shared/types";

export const PERSONAL_ADDRESS_KEYS = [
  "personal_street",
  "personal_barangay",
  "personal_city_municipality",
  "personal_province",
  "personal_region",
  "personal_postal_code",
] as const satisfies readonly (keyof PersonalAddressFields)[];

export function personalAddressFromUser(user: PersonalAddressFields): PersonalAddressFields {
  return Object.fromEntries(
    PERSONAL_ADDRESS_KEYS.map((key) => [key, user[key] ?? ""]),
  ) as PersonalAddressFields;
}

export function personalAddressPayload(values: PersonalAddressFields): PersonalAddressFields {
  return Object.fromEntries(
    PERSONAL_ADDRESS_KEYS.map((key) => [key, values[key]?.trim() || null]),
  ) as PersonalAddressFields;
}
