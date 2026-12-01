"use client";

import { useActionState } from "react";
import { saveDetails } from "@/app/actions/details";
import { SubmitButton } from "./submit-button";
import { Alert, CheckOption, Field, inputClass } from "./ui";

export type DetailsValues = Partial<Record<
  | "full_name" | "preferred_name" | "date_of_birth" | "sex" | "phone" | "address" | "preferred_language" | "allergies"
  | "emergency_name" | "emergency_relationship" | "emergency_phone" | "clinician_name" | "clinic_name" | "clinician_phone",
  string | null
>> & { include_in_summary?: boolean };

function Input({ name, label, values, type = "text", autoComplete, max }: {
  name: keyof DetailsValues;
  label: string;
  values: DetailsValues;
  type?: string;
  autoComplete?: string;
  max: number;
}) {
  return (
    <Field label={label}>
      <input name={name} type={type} maxLength={max} autoComplete={autoComplete} defaultValue={(values[name] as string | null | undefined) ?? ""} className={inputClass} />
    </Field>
  );
}

export function DetailsForm({ values }: { values: DetailsValues }) {
  const [state, action] = useActionState(saveDetails, null);
  return (
    <form key={JSON.stringify(values)} action={action} className="space-y-6">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}

      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">You</legend>
        <Input name="full_name" label="Full name" values={values} autoComplete="name" max={120} />
        <Input name="preferred_name" label="Preferred name" values={values} autoComplete="nickname" max={60} />
        <div className="grid grid-cols-2 gap-2">
          <Input name="date_of_birth" label="Date of birth" type="date" values={values} autoComplete="bday" max={10} />
          <Input name="sex" label="Sex" values={values} autoComplete="sex" max={40} />
        </div>
        <Input name="preferred_language" label="Preferred language" values={values} autoComplete="language" max={40} />
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Contact</legend>
        <Input name="phone" label="Phone" type="tel" values={values} autoComplete="tel" max={30} />
        <Field label="Address">
          <textarea name="address" rows={2} maxLength={300} autoComplete="street-address" defaultValue={values.address ?? ""} className={inputClass} />
        </Field>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Allergies</legend>
        <Field label="Allergies" hint="Medicines, foods, latex or anything else. Leave blank if none.">
          <textarea name="allergies" rows={2} maxLength={500} defaultValue={values.allergies ?? ""} className={inputClass} />
        </Field>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Emergency contact</legend>
        <Input name="emergency_name" label="Name" values={values} max={120} />
        <div className="grid grid-cols-2 gap-2">
          <Input name="emergency_relationship" label="Relationship" values={values} max={60} />
          <Input name="emergency_phone" label="Phone" type="tel" values={values} max={30} />
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-1 font-semibold">Your clinician</legend>
        <Input name="clinician_name" label="Clinician's name" values={values} max={120} />
        <Input name="clinic_name" label="Clinic" values={values} max={120} />
        <Input name="clinician_phone" label="Clinic phone" type="tel" values={values} max={30} />
      </fieldset>

      <CheckOption name="include_in_summary" label="Include these details in the summary for my clinician" defaultChecked={values.include_in_summary} />
      <SubmitButton className="w-full">Save details</SubmitButton>
    </form>
  );
}
