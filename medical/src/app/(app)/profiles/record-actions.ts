"use server";

import { revalidateRecords } from "@/lib/data-cache";

import { getFamilyAccess, requireProfileWriter } from "@/lib/auth";
import { knownValuesFrom, type KnownValues } from "@/lib/document-parser";
import { readUploadedFiles } from "@/lib/files";
import { labInsertRows, parseLabRowsField, reviewedLabRows } from "@/lib/labs";
import { parseRecordCategory } from "@/lib/record-category";
import {
  discardStoredDocument,
  storePrivateDocument,
} from "@/lib/store-document";
import { createClient } from "@/lib/supabase/server";
import {
  consultationDraftSchema,
  recordBody,
} from "@/lib/validation/extraction";
import { profileIdSchema } from "@/lib/validation/profile";

export type RecordActionResult = {
  error?: string;
  saved?: boolean;
};

async function ownedProfile(profileId: string) {
  const family = await requireProfileWriter(profileId);
  if (!family.familyId) {
    return { error: family.error ?? "Familia nu a putut fi încărcată." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, drive_folder_id")
    .eq("id", profileId)
    .eq("family_id", family.familyId)
    .maybeSingle();

  if (error) {
    console.error("ownedProfile", error.code);
    return { error: "Profilul nu a putut fi încărcat." };
  }
  if (!data) {
    return { error: "Profilul nu a fost găsit." };
  }

  return {
    familyId: family.familyId,
    profile: data as {
      id: string;
      display_name: string;
      drive_folder_id: string | null;
    },
  };
}

function refresh(profileId: string) {
  revalidateRecords(profileId);
}

function isMissingColumn(code: string | undefined) {
  return code === "42703" || code === "PGRST204";
}

async function storeRecordFiles(input: {
  familyId: string;
  profile: {
    id: string;
    display_name: string;
    drive_folder_id: string | null;
  };
  entries: FormDataEntryValue[];
  documentDate: string;
  category: string;
  body: string;
  title: string;
}): Promise<{ error: string } | { documentId: string | null; driveFileId: string | null }> {
  const present = input.entries.filter(
    (entry): entry is File => entry instanceof File && entry.size > 0,
  );
  if (present.length === 0) {
    return { documentId: null, driveFileId: null };
  }

  const uploaded = await readUploadedFiles(present);
  if ("error" in uploaded) {
    return { error: uploaded.error };
  }

  const storedFiles: { documentId: string; driveFileId: string }[] = [];
  for (const [index, file] of uploaded.files.entries()) {
    const stored = await storePrivateDocument({
      familyId: input.familyId,
      profile: input.profile,
      filename: file.filename,
      mimeType: file.mimeType,
      bytes: file.bytes,
      size: file.size,
      documentDate: input.documentDate,
      category: input.category,
      extractedText: index === 0 ? input.body : "",
      title: index === 0 ? input.title : null,
      recordId: storedFiles[0]?.documentId ?? null,
    });
    if ("error" in stored) {
      if (storedFiles[0]) {
        await discardStoredDocument(
          input.familyId,
          storedFiles[0].documentId,
          storedFiles[0].driveFileId,
        );
      }
      return { error: stored.error };
    }
    storedFiles.push(stored);
  }

  return {
    documentId: storedFiles[0]?.documentId ?? null,
    driveFileId: storedFiles[0]?.driveFileId ?? null,
  };
}

export async function createConsultation(
  _previous: RecordActionResult,
  formData: FormData,
): Promise<RecordActionResult> {
  const parsedId = profileIdSchema.safeParse(formData.get("profileId"));
  const parsed = consultationDraftSchema.safeParse({
    doctorName: formData.get("doctorName") ?? "",
    clinicName: formData.get("clinicName") ?? "",
    specialty: formData.get("specialty") ?? "",
    consultationDate: formData.get("consultationDate") ?? "",
    summary: formData.get("summary") ?? "",
    recommendations: formData.get("recommendations") ?? "",
  });
  if (!parsedId.success || !parsed.success) {
    return { error: "Verifică datele consultației." };
  }
  if (!parsed.data.consultationDate) {
    return { error: "Data este obligatorie." };
  }

  const title = String(formData.get("title") ?? "").trim().slice(0, 160);
  if (!title) {
    return { error: "Titlul este obligatoriu." };
  }

  const owner = await ownedProfile(parsedId.data);
  if ("error" in owner) {
    return { error: owner.error };
  }

  const hasFiles = formData
    .getAll("file")
    .some((entry) => entry instanceof File && entry.size > 0);
  const category = parseRecordCategory(formData.get("category"));
  const labRows =
    category === "Analiză" ? parseLabRowsField(formData.get("labRows")) : [];
  if (!parsed.data.summary && !parsed.data.recommendations && !hasFiles && labRows.length === 0) {
    return { error: "Scrie o notă, adaugă valori sau atașează un fișier." };
  }

  const body = recordBody({
    idnp: "",
    extractedText: "",
    consultation: parsed.data,
    labTests: [],
  });
  const files = await storeRecordFiles({
    familyId: owner.familyId,
    profile: owner.profile,
    entries: formData.getAll("file"),
    documentDate: parsed.data.consultationDate,
    category,
    body,
    title,
  });
  if ("error" in files) {
    return { error: files.error };
  }

  const supabase = await createClient();

  // With attached files the document row is the record. Reviewed lab values
  // are linked to it so they appear in the record and in the lab history.
  if (files.documentId) {
    if (labRows.length > 0) {
      const { error } = await supabase.from("lab_tests").insert(
        labInsertRows({
          profileId: owner.profile.id,
          rows: labRows,
          fallbackDate: parsed.data.consultationDate,
          category,
          sourceDocumentId: files.documentId,
        }),
      );
      if (error) {
        console.error("createConsultation labs", error.code);
        return { error: "Valorile analizelor nu au putut fi salvate." };
      }
    }
    refresh(owner.profile.id);
    return { saved: true };
  }

  if (category === "Analiză" && labRows.length > 0) {
    const { error } = await supabase.from("lab_tests").insert(
      labInsertRows({
        profileId: owner.profile.id,
        rows: labRows,
        fallbackDate: parsed.data.consultationDate,
        category,
      }),
    );
    if (error) {
      console.error("createConsultation labs", error.code);
      return { error: "Valorile analizelor nu au putut fi salvate." };
    }
    refresh(owner.profile.id);
    return { saved: true };
  }

  if (category === "Analiză") {
    const { error } = await supabase.from("lab_tests").insert({
      profile_id: owner.profile.id,
      test_name: title,
      category,
      sample_date: parsed.data.consultationDate,
      result_text: parsed.data.summary || null,
    });
    if (error) {
      console.error("createConsultation lab", error.code);
      return { error: "Analiza nu a putut fi salvată." };
    }
    refresh(owner.profile.id);
    return { saved: true };
  }

  const base = {
    profile_id: owner.profile.id,
    doctor_name: parsed.data.doctorName || null,
    clinic_name: parsed.data.clinicName || null,
    specialty: parsed.data.specialty || null,
    consultation_date: parsed.data.consultationDate,
    summary: parsed.data.summary || null,
    recommendations: parsed.data.recommendations || null,
  };
  let { error } = await supabase
    .from("consultations")
    .insert({ ...base, title, category });
  if (error && isMissingColumn(error.code)) {
    // Before the title migration the title travels as the first paragraph.
    ({ error } = await supabase.from("consultations").insert({
      ...base,
      specialty:
        base.specialty ?? (category === "Investigație" ? title : null),
      summary: parsed.data.summary
        ? `${title}\n\n${parsed.data.summary}`
        : title,
    }));
  }
  if (error) {
    console.error("createConsultation", error.code);
    return { error: "Înregistrarea nu a putut fi salvată." };
  }

  refresh(owner.profile.id);
  return { saved: true };
}

/** Values already used in the family, for suggestions and autocomplete. */
export async function loadKnownValues(): Promise<KnownValues> {
  const empty = { doctors: [], clinics: [], specialties: [] };
  const family = await getFamilyAccess();
  if (!family.familyId) {
    return empty;
  }
  const supabase = await createClient();
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id")
    .eq("family_id", family.familyId);
  const ids = ((profiles ?? []) as { id: string }[]).map((row) => row.id);
  if (ids.length === 0) {
    return empty;
  }
  const { data, error } = await supabase
    .from("consultations")
    .select("doctor_name, clinic_name, specialty")
    .in("profile_id", ids)
    .order("consultation_date", { ascending: false })
    .limit(500);
  if (error || !data) {
    return empty;
  }
  return knownValuesFrom(data);
}

/** Adds reviewed lab values to an existing document. */
export async function addRecordLabs(
  recordId: string,
  rows: unknown,
): Promise<RecordActionResult> {
  const parsedId = profileIdSchema.safeParse(recordId);
  const reviewed = reviewedLabRows(rows);
  if (!parsedId.success) {
    return { error: "Înregistrarea nu este validă." };
  }
  if (reviewed.length === 0) {
    return { error: "Confirmă cel puțin o valoare." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("medical_documents")
    .select("id, profile_id, document_date, category")
    .eq("id", parsedId.data)
    .maybeSingle();
  if (error || !data) {
    return { error: "Înregistrarea nu a fost găsită." };
  }
  const row = data as {
    id: string;
    profile_id: string;
    document_date: string | null;
    category: string | null;
  };
  const family = await requireProfileWriter(row.profile_id);
  if (!family.familyId) {
    return { error: family.error ?? "Familia nu a putut fi încărcată." };
  }
  const inserted = await supabase.from("lab_tests").insert(
    labInsertRows({
      profileId: row.profile_id,
      rows: reviewed,
      fallbackDate: row.document_date || new Date().toISOString().slice(0, 10),
      category: row.category || "Analiză",
      sourceDocumentId: row.id,
    }),
  );
  if (inserted.error) {
    console.error("addRecordLabs", inserted.error.code);
    return { error: "Valorile analizelor nu au putut fi salvate." };
  }
  revalidateRecords(row.profile_id, row.id);
  return { saved: true };
}
