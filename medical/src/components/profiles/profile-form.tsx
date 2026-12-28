"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import {
  createProfile,
  updateProfile,
} from "@/app/(app)/profiles/actions";
import {
  emptyIdentityDraft,
  ProfileIdentityFields,
  saveIdentityDraft,
  type IdentityDraft,
  type ProfileIdentityDoc,
} from "@/components/profiles/profile-identity-docs";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  BLOOD_TYPES,
  profileSchema,
  type ProfileInput,
} from "@/lib/validation/profile";

const emptyValues: ProfileInput = {
  displayName: "",
  birthDate: "",
  idnp: "",
  notes: "",
  allergies: "",
  chronicConditions: "",
  bloodType: "",
  emergencyNotes: "",
  noKnownAllergies: false,
  emergencyContactName: "",
  emergencyContactPhone: "",
  familyDoctor: "",
  familyDoctorPhone: "",
};

export function ProfileForm({
  profileId,
  formId,
  defaultValues = emptyValues,
  submitLabel,
  hideActions = false,
  onDone,
  onPendingChange,
  identityDoc = null,
  driveConnected = false,
}: {
  profileId?: string;
  formId?: string;
  defaultValues?: ProfileInput;
  submitLabel: string;
  hideActions?: boolean;
  onDone?: () => void;
  onPendingChange?: (pending: boolean) => void;
  identityDoc?: ProfileIdentityDoc | null;
  driveConnected?: boolean;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const [identityCleared, setIdentityCleared] = useState(false);
  const [identityDraft, setIdentityDraft] = useState<IdentityDraft>(() =>
    emptyIdentityDraft(identityDoc),
  );
  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues,
  });
  const noKnownAllergies = useWatch({ control: form.control, name: "noKnownAllergies" });
  const idPrefix = profileId ?? formId ?? "profile";
  const activeIdentityDoc = identityCleared ? null : identityDoc;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    onPendingChange?.(true);
    try {
      const result = profileId
        ? await updateProfile(profileId, values)
        : await createProfile(values);

      if (result.error) {
        setFormError(result.error);
        return;
      }

      const savedProfileId = profileId ?? result.id;
      if (!savedProfileId) {
        setFormError("Profilul a fost salvat, dar actul nu a putut fi legat.");
        return;
      }
      // Existing people manage identity documents from the Acte tab.
      const identityResult = profileId
        ? {}
        : await saveIdentityDraft({
            profileId: savedProfileId,
            existing: activeIdentityDoc,
            draft: identityDraft,
            driveConnected,
          });
      if (identityResult.error) {
        setFormError(identityResult.error);
        return;
      }

      if (!profileId) {
        form.reset(emptyValues);
        setIdentityDraft(emptyIdentityDraft(null));
        setIdentityCleared(false);
      }
      onDone?.();
    } finally {
      onPendingChange?.(false);
    }
  });

  return (
    <form
      id={formId}
      method="post"
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      noValidate
    >
      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor={profileId ? `name-${profileId}` : "name"} required>Nume</Label>
        <Input
          id={profileId ? `name-${profileId}` : "name"}
          autoComplete="name"
          className="h-11"
          aria-invalid={Boolean(form.formState.errors.displayName)}
          {...form.register("displayName")}
        />
        {form.formState.errors.displayName ? (
          <p className="text-sm text-destructive">
            {form.formState.errors.displayName.message}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={profileId ? `birth-${profileId}` : "birth"}>
          Data nașterii
        </Label>
        <Input
          id={profileId ? `birth-${profileId}` : "birth"}
          type="date"
          className="h-11"
          aria-invalid={Boolean(form.formState.errors.birthDate)}
          {...form.register("birthDate")}
        />
        {form.formState.errors.birthDate ? (
          <p className="text-sm text-destructive">
            {form.formState.errors.birthDate.message}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={profileId ? `idnp-${profileId}` : "idnp"}>IDNP</Label>
        <Input
          id={profileId ? `idnp-${profileId}` : "idnp"}
          inputMode="numeric"
          autoComplete="off"
          maxLength={13}
          className="h-11"
          aria-invalid={Boolean(form.formState.errors.idnp)}
          {...form.register("idnp")}
        />
        {form.formState.errors.idnp ? (
          <p className="text-sm text-destructive">
            {form.formState.errors.idnp.message}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            13 cifre. Documentele scanate se asociază după acest număr.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={profileId ? `notes-${profileId}` : "notes"}>Note</Label>
        <Textarea
          id={profileId ? `notes-${profileId}` : "notes"}
          className="min-h-24"
          aria-invalid={Boolean(form.formState.errors.notes)}
          {...form.register("notes")}
        />
        {form.formState.errors.notes ? (
          <p className="text-sm text-destructive">
            {form.formState.errors.notes.message}
          </p>
        ) : null}
      </div>

      <fieldset className="flex flex-col gap-4 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Fișă de urgență</legend>
        <p className="text-sm text-muted-foreground">
          Completat de familie, nu verificat de un medic. Apare în Sumar,
          ca să fie la îndemână la doctor sau la urgență.
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`blood-${idPrefix}`}>Grupa de sânge</Label>
          <Select
            id={`blood-${idPrefix}`}
            aria-invalid={Boolean(form.formState.errors.bloodType)}
            {...form.register("bloodType")}
          >
            <option value="">Necunoscută</option>
            {BLOOD_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
          {form.formState.errors.bloodType ? (
            <p className="text-sm text-destructive">
              {form.formState.errors.bloodType.message}
            </p>
          ) : null}
        </div>
        {(
          [
            ["allergies", "Alergii", "Ex: penicilină, arahide"],
            ["chronicConditions", "Afecțiuni cronice", "Ex: astm, diabet"],
            ["emergencyNotes", "Note de urgență", "Ce trebuie să știe un medic imediat"],
          ] as const
        ).map(([field, label, placeholder]) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={`${field}-${idPrefix}`}>{label}</Label>
            {field === "allergies" ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  {...form.register("noKnownAllergies", {
                    onChange: (event) => {
                      if (event.target.checked) form.setValue("allergies", "");
                    },
                  })}
                />
                Fără alergii cunoscute
              </label>
            ) : null}
            <Textarea
              id={`${field}-${idPrefix}`}
              className={
                field === "allergies" && noKnownAllergies ? "hidden" : "min-h-20"
              }
              placeholder={placeholder}
              aria-invalid={Boolean(form.formState.errors[field])}
              aria-describedby={
                form.formState.errors[field] ? `${field}-${idPrefix}-error` : undefined
              }
              {...form.register(field)}
            />
            {form.formState.errors[field] ? (
              <p
                id={`${field}-${idPrefix}-error`}
                className="text-sm text-destructive"
              >
                {form.formState.errors[field]?.message}
              </p>
            ) : null}
          </div>
        ))}
        {(
          [
            ["emergencyContactName", "Contact de urgență", 160, "text"],
            ["emergencyContactPhone", "Telefon contact de urgență", 40, "tel"],
            ["familyDoctor", "Medic de familie", 160, "text"],
            ["familyDoctorPhone", "Telefon medic de familie", 40, "tel"],
          ] as const
        ).map(([field, label, max, type]) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={`${field}-${idPrefix}`}>{label}</Label>
            <Input
              id={`${field}-${idPrefix}`}
              type={type}
              maxLength={max}
              autoComplete="off"
              aria-invalid={Boolean(form.formState.errors[field])}
              {...form.register(field)}
            />
            {form.formState.errors[field] ? (
              <p className="text-sm text-destructive">{form.formState.errors[field]?.message}</p>
            ) : null}
          </div>
        ))}
      </fieldset>

      {profileId ? null : (
      <ProfileIdentityFields
        idPrefix={idPrefix}
        doc={activeIdentityDoc}
        draft={identityDraft}
        onChange={setIdentityDraft}
        driveConnected={driveConnected}
        onDeleted={() => setIdentityCleared(true)}
      />
      )}
      {hideActions ? null : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="submit"
            className="h-11 sm:min-w-36"
            loading={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? "Se salvează…" : submitLabel}
          </Button>
          {onDone ? (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={onDone}
            >
              Renunță
            </Button>
          ) : null}
        </div>
      )}
    </form>
  );
}

export function AddProfileButton({
  driveConnected = false,
  compact = false,
}: {
  driveConnected?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const formId = "add-profile-form";

  return (
    <>
      <Button
        type="button"
        variant={compact ? "ghost" : "default"}
        className={compact ? "text-primary" : "h-11 sm:w-fit"}
        onClick={() => setOpen(true)}
      >
        <UserPlus aria-hidden />
        Adaugă persoană
      </Button>
      <FormDialog
        open={open}
        title="Adaugă persoană"
        pending={pending}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Renunță
            </Button>
            <Button
              type="submit"
              form={formId}
              className="h-11 sm:w-fit"
              loading={pending}
            >
              {pending ? "Se salvează…" : "Adaugă persoană"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Numele, data nașterii și IDNP-ul. Documentele scanate se asociază
          după IDNP și rămân în folderul privat din Google Drive.
        </p>
        <ProfileForm
          key={open ? "open" : "closed"}
          formId={formId}
          submitLabel="Adaugă persoană"
          hideActions
          driveConnected={driveConnected}
          onDone={() => setOpen(false)}
          onPendingChange={setPending}
        />
      </FormDialog>
    </>
  );
}
