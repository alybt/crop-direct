import {
  BUSINESS_REGISTRATION_LABELS,
  BUSINESS_TYPES,
  PH_REGIONS,
} from "@/shared/constants";
import type { BusinessProfileFields } from "@/shared/types";
import { Field, Input, Select } from "@/shared/ui/input";

export type BusinessFieldKey = keyof BusinessProfileFields;
export type BusinessFieldsMode = "buyer" | "farmer" | "business_owner" | "full";

/**
 * Reusable Step 4 & profile fields:
 * - "buyer": delivery address only
 * - "farmer": optional farm name + farm location address
 * - "business_owner" / "full": company details (dynamic reg. no. + TIN) + company address
 */
export function BusinessFields({
  values,
  onChange,
  required = false,
  mode = "full",
}: {
  values: BusinessProfileFields;
  onChange: (key: BusinessFieldKey, value: string) => void;
  required?: boolean;
  mode?: BusinessFieldsMode;
}) {
  const showCompanyFields = mode === "business_owner" || mode === "full";
  const showFarmName = mode === "farmer";
  const registrationLabel =
    (values.business_type && BUSINESS_REGISTRATION_LABELS[values.business_type]) ||
    "Registration number (DTI, SEC, or CDA)";

  const sectionHeading =
    mode === "buyer"
      ? "Delivery address"
      : mode === "farmer"
        ? "Farm location"
        : "Company information & address";

  const sectionDescription =
    mode === "buyer"
      ? "Where your crop orders or deliveries will be received."
      : mode === "farmer"
        ? "Tell us where your farm is located. No company registration is needed."
        : required
          ? "Required for registered businesses with branches and managers."
          : "Optional — you can add these details later from your profile.";

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-stone-900">{sectionHeading}</p>
        <p className="mt-1 text-xs text-stone-500">{sectionDescription}</p>
      </div>

      {showFarmName ? (
        <Field label="Farm name" hint="Optional — you may also use your farm group name.">
          <Input
            value={values.farm_name ?? ""}
            onChange={(event) => onChange("farm_name", event.target.value)}
            placeholder="e.g., Sanito Family Farm"
          />
        </Field>
      ) : null}

      {showCompanyFields ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company / farm group name" required={required}>
              <Input
                required={required}
                value={values.company_name ?? ""}
                onChange={(event) => onChange("company_name", event.target.value)}
                placeholder="e.g., Sibugay Crop Producers Corp."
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={registrationLabel}
              required={required}
              hint={
                values.business_type === "Farm Group / Association"
                  ? "For registered groups (unregistered groups can sign up as Farmer / Seller)."
                  : undefined
              }
            >
              <Input
                required={required}
                value={values.registration_number ?? values.tin_dti_number ?? ""}
                onChange={(event) => onChange("registration_number", event.target.value)}
                placeholder="Registration number"
              />
            </Field>
            <Field
              label="TIN (Tax Identification Number)"
              required={required}
              hint="BIR Tax Identification Number."
            >
              <Input
                required={required}
                value={values.tin ?? ""}
                onChange={(event) => onChange("tin", event.target.value)}
                placeholder="123-456-789-000"
              />
            </Field>
          </div>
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