import { PH_REGIONS } from "@/shared/constants";
import type { PersonalAddressFields } from "@/shared/types";
import { Field, Input, Select } from "@/shared/ui/input";

export type PersonalAddressKey = keyof PersonalAddressFields;

export function PersonalAddressInputs({
  values,
  onChange,
}: {
  values: PersonalAddressFields;
  onChange: (key: PersonalAddressKey, value: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-stone-900">Personal address</p>
        <p className="mt-1 text-xs text-stone-500">
          Optional address for this account, separate from the company address.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Street / house no.">
          <Input
            value={values.personal_street ?? ""}
            onChange={(event) => onChange("personal_street", event.target.value)}
            placeholder="12 Rizal Avenue"
            autoComplete="address-line1"
          />
        </Field>
        <Field label="Barangay">
          <Input
            value={values.personal_barangay ?? ""}
            onChange={(event) => onChange("personal_barangay", event.target.value)}
            placeholder="Barangay Sanito"
            autoComplete="address-level3"
          />
        </Field>
        <Field label="City / municipality">
          <Input
            value={values.personal_city_municipality ?? ""}
            onChange={(event) => onChange("personal_city_municipality", event.target.value)}
            placeholder="Ipil"
            autoComplete="address-level2"
          />
        </Field>
        <Field label="Province">
          <Input
            value={values.personal_province ?? ""}
            onChange={(event) => onChange("personal_province", event.target.value)}
            placeholder="Zamboanga Sibugay"
            autoComplete="address-level1"
          />
        </Field>
        <Field label="Region">
          <Select
            value={values.personal_region ?? ""}
            onChange={(event) => onChange("personal_region", event.target.value)}
          >
            <option value="">Select region</option>
            {PH_REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Postal code">
          <Input
            value={values.personal_postal_code ?? ""}
            onChange={(event) => onChange("personal_postal_code", event.target.value)}
            placeholder="7001"
            autoComplete="postal-code"
          />
        </Field>
      </div>
    </div>
  );
}
