"use server";

import { redirect } from "next/navigation";

import {
  revalidatePeople,
  revalidateProfileDocsCard,
} from "@/lib/data-cache";

import { getAdminFamilyId, requireWriter } from "@/lib/auth";
import { renameDriveFolder, trashDriveFile } from "@/lib/google-drive";
import { createClient } from "@/lib/supabase/server";
import {
  profileIdSchema,
  profileSchema,
  type ProfileInput,
} from "@/lib/validation/profile";

export type ProfileActionResult = {
  error?: string;
  id?: string;
};

function emptyToNull(value: string) {
  return value === "" ? null : value;
}

function healthColumns(input: ProfileInput) {
  return {
    allergies: emptyToNull(input.allergies),
    chronic_conditions: emptyToNull(input.chronicConditions),
    blood_type: emptyToNull(input.bloodType),
    emergency_notes: emptyToNull(input.emergencyNotes),
  };
}

function contactColumns(input: ProfileInput) {
  return {
    no_known_allergies: Boolean(input.noKnownAllergies) && !input.allergies,
    emergency_contact_name: input.emergencyContactName || null,
    emergency_contact_phone: input.emergencyContactPhone || null,
    family_doctor: input.familyDoctor || null,
    family_doctor_phone: input.familyDoctorPhone || null,
  };
}

function hasContacts(input: ProfileInput) {
  return Object.values(contactColumns(input)).some(Boolean);
}

function missingColumn(code: string | undefined) {
  return code === "42703" || code === "PGRST204";
}

const MISSING_MIGRATION =
  "Câmpurile noi ale fișei de urgență necesită ultima migrație a bazei de date.";

export async function createProfile(
  input: ProfileInput,
): Promise<ProfileActionResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Verifică datele profilului." };
  }

  const family = await getAdminFamilyId();
  if (!family.familyId) {
    return { error: family.error ?? "Familia nu a putut fi încărcată." };
  }

  const supabase = await createClient();
  const row = {
    family_id: family.familyId,
    display_name: parsed.data.displayName,
    birth_date: emptyToNull(parsed.data.birthDate),
    idnp: emptyToNull(parsed.data.idnp),
    notes: emptyToNull(parsed.data.notes),
    ...healthColumns(parsed.data),
  };
  let { data, error } = await supabase
    .from("profiles")
    .insert({ ...row, ...contactColumns(parsed.data) })
    .select("id")
    .single();
  if (error && missingColumn(error.code)) {
    if (hasContacts(parsed.data)) {
      return { error: MISSING_MIGRATION };
    }
    ({ data, error } = await supabase.from("profiles").insert(row).select("id").single());
  }
  if (error) {
    console.error("createProfile", error.code);
    if (error.code === "23505") {
      return { error: "Acest IDNP este deja folosit la alt profil." };
    }
    return { error: "Profilul nu a putut fi salvat." };
  }

  revalidatePeople();
  return { id: (data as { id: string }).id };
}

export async function updateProfile(
  id: string,
  input: ProfileInput,
): Promise<ProfileActionResult> {
  const parsedId = profileIdSchema.safeParse(id);
  const parsed = profileSchema.safeParse(input);
  if (!parsedId.success || !parsed.success) {
    return { error: "Verifică datele profilului." };
  }

  const family = await requireWriter();
  if (!family.familyId) {
    return { error: family.error ?? "Familia nu a putut fi încărcată." };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("profiles")
    .select("drive_folder_id")
    .eq("id", parsedId.data)
    .eq("family_id", family.familyId)
    .maybeSingle();

  const row = {
    display_name: parsed.data.displayName,
    birth_date: emptyToNull(parsed.data.birthDate),
    idnp: emptyToNull(parsed.data.idnp),
    notes: emptyToNull(parsed.data.notes),
    ...healthColumns(parsed.data),
  };
  const familyId = family.familyId;
  const save = (values: Record<string, unknown>) =>
    supabase
      .from("profiles")
      .update(values)
      .eq("id", parsedId.data)
      .eq("family_id", familyId)
      .select("id")
      .maybeSingle();
  let { data, error } = await save({ ...row, ...contactColumns(parsed.data) });
  if (error && missingColumn(error.code)) {
    if (hasContacts(parsed.data)) {
      return { error: MISSING_MIGRATION };
    }
    ({ data, error } = await save(row));
  }
  if (error) {
    console.error("updateProfile", error.code);
    if (error.code === "23505") {
      return { error: "Acest IDNP este deja folosit la alt profil." };
    }
    return { error: "Profilul nu a putut fi salvat." };
  }

  if (!data) {
    return { error: "Profilul nu a fost găsit." };
  }

  const folderId = (existing as { drive_folder_id: string | null } | null)
    ?.drive_folder_id;
  if (folderId) {
    try {
      await renameDriveFolder(
        family.familyId,
        folderId,
        parsed.data.displayName,
      );
    } catch (renameError) {
      console.error(
        "updateProfile",
        renameError instanceof Error ? renameError.name : "unknown",
      );
    }
  }

  revalidatePeople(parsedId.data);
  return {};
}

export async function deleteProfile(id: string): Promise<ProfileActionResult> {
  const parsedId = profileIdSchema.safeParse(id);
  if (!parsedId.success) {
    return { error: "Profilul nu este valid." };
  }

  const family = await getAdminFamilyId();
  if (!family.familyId) {
    return { error: family.error ?? "Familia nu a putut fi încărcată." };
  }

  const supabase = await createClient();
  const { data: documents, error: documentsError } = await supabase
    .from("medical_documents")
    .select("drive_file_id")
    .eq("profile_id", parsedId.data);

  if (documentsError) {
    console.error("deleteProfile", documentsError.code);
    return { error: "Profilul nu a putut fi șters." };
  }

  for (const document of (documents ?? []) as { drive_file_id: string }[]) {
    try {
      await trashDriveFile(family.familyId, document.drive_file_id);
    } catch (trashError) {
      console.error(
        "deleteProfile",
        trashError instanceof Error ? trashError.name : "unknown",
      );
      return {
        error:
          "Profilul nu a fost șters. Un fișier din Google Drive nu a putut fi mutat la coș.",
      };
    }
  }

  const { data, error } = await supabase
    .from("profiles")
    .delete()
    .eq("id", parsedId.data)
    .eq("family_id", family.familyId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("deleteProfile", error.code);
    return { error: "Profilul nu a putut fi șters." };
  }

  if (!data) {
    return { error: "Profilul nu a fost găsit." };
  }

  revalidateProfileDocsCard(parsedId.data);
  revalidatePeople();
  redirect("/");
}
