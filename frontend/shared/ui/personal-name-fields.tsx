import { Field, Input } from "@/shared/ui/input";

export function PersonalNameFields({
  firstName,
  middleName,
  lastName,
  setFirstName,
  setMiddleName,
  setLastName,
  disabled,
}: {
  firstName: string;
  middleName: string;
  lastName: string;
  setFirstName: (value: string) => void;
  setMiddleName: (value: string) => void;
  setLastName: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="First name" required>
        <Input aria-label="First name" required disabled={disabled} value={firstName}
          onChange={(event) => setFirstName(event.target.value)} placeholder="Maria" autoComplete="given-name" />
      </Field>
      <Field label="Middle name" hint="Optional">
        <Input aria-label="Middle name" disabled={disabled} value={middleName}
          onChange={(event) => setMiddleName(event.target.value)} placeholder="Clara" autoComplete="additional-name" />
      </Field>
      <Field label="Last name" required>
        <Input aria-label="Last name" required disabled={disabled} value={lastName}
          onChange={(event) => setLastName(event.target.value)} placeholder="Santos" autoComplete="family-name" />
      </Field>
    </div>
  );
}
