import { BUSINESS_TYPES, PH_REGIONS } from "@/shared/constants";
import type { BusinessProfileFields } from "@/shared/types";
import { Field, Input, Select } from "@/shared/ui/input";

export type BusinessFieldKey = keyof BusinessProfileFields;

/**
 * Reusable company/farm group and address fields for registration, profile,
 * and admin user forms. Sellers and business owners pass `required` to make
 * the full set mandatory; other roles can leave it blank and fill it later.
 */
export function BusinessFields({
  values,
  onChange,
  required = false,
  addressOnly = false,
}: {
  values: BusinessProfileFields;
  onChange: (key: BusinessFieldKey, value: string) => void;
  required?: boolean;
  addressOnly?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-stone-900">
          {addressOnly ? "Address" : "Company / farm group & address"}
        </p>
        <p className="mt-1 text-xs text-stone-500">
          {addressOnly
            ? "Add your home or delivery address."
            : required
              ? "Required for sellers and business owners. One company per account; use branches for additional sites."
              : "Optional — you can add these details later from your profile."}
        </p>
      </div>

      {!addressOnly ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company / farm group name" required={required}>
              <Input
                required={required}
                value={values.company_name ?? ""}
                onChange={(event) => onChange("company_name", event.target.value)}
                placeholder="Rosa Mango Group"
                autoComplete="organization"
              />
            </Field>
            <Field label="Business type" required={required}>
              <Select
                required={required}
                value={values.business_type ?? ""}
                onChange={(event) => onChange("business_type", event.target.value)}
              >
                <option value="">Select business type</option>
                {BUSINESS_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field
            label="TIN / DTI registration number"
            required={required}
            hint="Tax Identification Number or DTI business registration number."
          >
            <Input
              required={required}
              value={values.tin_dti_number ?? ""}
              onChange={(event) => onChange("tin_dti_number", event.target.value)}
              placeholder="123-456-789-000"
            />
          </Field>
        </>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Street / house no." required={required}>
          <Input
            required={required}
            value={values.street ?? ""}
            onChange={(event) => onChange("street", event.target.value)}
            placeholder="12 Rizal Avenue"
            autoComplete="address-line1"
          />
        </Field>
        <Field label="Barangay" required={required}>
          <Input
            required={required}
            value={values.barangay ?? ""}
            onChange={(event) => onChange("barangay", event.target.value)}
            placeholder="Barangay Sanito"
            autoComplete="address-level3"
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="City / municipality" required={required}>
          <Input
            required={required}
            value={values.city_municipality ?? ""}
            onChange={(event) => onChange("city_municipality", event.target.value)}
            placeholder="Ipil"
            autoComplete="address-level2"
          />
        </Field>
        <Field label="Province" required={required}>
          <Input
            required={required}
            value={values.province ?? ""}
            onChange={(event) => onChange("province", event.target.value)}
            placeholder="Zamboanga Sibugay"
            autoComplete="address-level1"
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Region" required={required}>
          <Select
            required={required}
            value={values.region ?? ""}
            onChange={(event) => onChange("region", event.target.value)}
          >
            <option value="">Select region</option>
            {PH_REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Postal code" required={required}>
          <Input
            required={required}
            value={values.postal_code ?? ""}
            onChange={(event) => onChange("postal_code", event.target.value)}
            placeholder="7001"
            autoComplete="postal-code"
          />
        </Field>
      </div>
    </div>
  );
}
