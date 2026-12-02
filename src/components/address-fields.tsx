"use client";

import { addressFormat, COUNTRIES } from "@/lib/countries";

// The fields of a delivery address, for the checkout and the address book alike. The country comes
// first because it decides the rest: whether there is a state or a county to give, what the postal
// code is called and what it looks like (rules in lib/countries.ts, checked again on the server).

export type AddressFieldValues = {
  country: string;
  fullName: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  phone: string;
};
export type AddressFieldErrors = Partial<Record<keyof AddressFieldValues, string>>;

type Props = {
  values: AddressFieldValues;
  onChange: (name: keyof AddressFieldValues, value: string) => void;
  errors?: AddressFieldErrors;
};

export function AddressFields({ values, onChange, errors = {} }: Props) {
  const format = addressFormat(values.country);
  // Everything an input needs to show and update one of the values.
  const bind = (name: keyof AddressFieldValues) => ({
    name,
    value: values[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange(name, event.target.value),
    "aria-invalid": Boolean(errors[name]),
    className: "field",
  });

  return (
    <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
      <Field label="Country or territory" error={errors.country}>
        <select {...bind("country")} required autoComplete="country">
          <option value="" disabled>
            Choose a country
          </option>
          {COUNTRIES.map((country) => (
            <option key={country.code} value={country.code}>
              {country.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Full name" error={errors.fullName}>
        <input {...bind("fullName")} required minLength={2} maxLength={100} autoComplete="name" />
      </Field>
      <Field label="Street and number" error={errors.line1}>
        <input {...bind("line1")} required minLength={3} maxLength={200} autoComplete="address-line1" />
      </Field>
      <Field label="Flat, floor, building (optional)" error={errors.line2}>
        <input {...bind("line2")} maxLength={200} autoComplete="address-line2" />
      </Field>
      <Field label="Town or city" error={errors.city}>
        <input {...bind("city")} required minLength={2} maxLength={100} autoComplete="address-level2" />
      </Field>
      <Field label={format.region ? format.region.label : "Region (optional)"} error={errors.region}>
        <input {...bind("region")} required={format.region?.required} maxLength={100} autoComplete="address-level1" />
      </Field>
      {format.postal && (
        <Field
          label={format.postal.required ? format.postal.label : `${format.postal.label} (optional)`}
          error={errors.postalCode}
          hint={format.postal.example ? `Like ${format.postal.example}` : undefined}
        >
          <input {...bind("postalCode")} required={format.postal.required} maxLength={12} autoComplete="postal-code" />
        </Field>
      )}
      <Field label="Phone (optional)" error={errors.phone} hint="With the country code, so the driver can call if nobody answers.">
        <input {...bind("phone")} type="tel" maxLength={20} autoComplete="tel" />
      </Field>
    </div>
  );
}

function Field({ label, error, hint, className = "", children }: { label: string; error?: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="field-error block">{error}</span> : hint ? <span className="hint block">{hint}</span> : null}
    </label>
  );
}
