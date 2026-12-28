import { Suspense } from "react";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/layout/back-link";
import { PageFallback } from "@/components/layout/page-fallback";
import { ProfileDetail } from "@/components/profiles/profile-list";
import { canWrite, getPageFamilyAccess, requireProfileWriter } from "@/lib/auth";
import { EMERGENCY_EXTRA_COLUMNS, type EmergencyExtras } from "@/lib/emergency";
import { loadHealth } from "@/lib/health";
import { loadProfileDocsCard } from "@/lib/profile-docs-card";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Persoană",
};

export const instant = false;

export const maxDuration = 60;

export default function ProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/" label="Acasă" />
      <Suspense fallback={<PageFallback label="Se încarcă persoana…" />}>
        <ProfileSection params={params} />
      </Suspense>
    </div>
  );
}

async function ProfileSection({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    notFound();
  }

  const family = await getPageFamilyAccess();
  if (!family.familyId) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {family.error}
      </p>
    );
  }

  const supabase = await createClient();
  const [
    profileResult,
    documentsResult,
    consultationsResult,
    labsResult,
    docsCard,
    connectionResult,
    writer,
    health,
    extrasResult,
    noteMetaResult,
  ] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, display_name, birth_date, idnp, notes, allergies, chronic_conditions, blood_type, emergency_notes",
        )
        .eq("family_id", family.familyId)
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("medical_documents")
        .select(
          "id, profile_id, original_filename, document_date, category, title, record_id, mime_type",
        )
        .eq("profile_id", id)
        .order("document_date", { ascending: false }),
      supabase
        .from("consultations")
        .select(
          "id, profile_id, source_document_id, consultation_date, doctor_name, specialty, summary",
        )
        .eq("profile_id", id)
        .order("consultation_date", { ascending: false }),
      supabase
        .from("lab_tests")
        .select(
          "id, profile_id, source_document_id, test_name, sample_date, result_value, result_text, unit, reference_min, reference_max, reference_text",
        )
        .eq("profile_id", id)
        .order("sample_date", { ascending: false }),
      loadProfileDocsCard(family.familyId, id),
      supabase
        .from("google_drive_connections")
        .select("family_id")
        .eq("family_id", family.familyId)
        .maybeSingle(),
      requireProfileWriter(id),
      loadHealth(id),
      supabase
        .from("profiles")
        .select(EMERGENCY_EXTRA_COLUMNS)
        .eq("family_id", family.familyId)
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("consultations")
        .select("id, title, category")
        .eq("profile_id", id)
        .is("source_document_id", null),
    ]);

  let documentsError = documentsResult.error;
  let documentsData = documentsResult.data;
  if (documentsError?.code === "42703" || documentsError?.code === "PGRST204") {
    const withRecord = await supabase
      .from("medical_documents")
      .select(
        "id, profile_id, original_filename, document_date, category, record_id",
      )
      .eq("profile_id", id)
      .order("document_date", { ascending: false });
    if (!withRecord.error) {
      documentsError = null;
      documentsData = (withRecord.data ?? []).map((row) => ({
        ...row,
        title: null,
        mime_type: null,
      }));
    } else {
      const retry = await supabase
        .from("medical_documents")
        .select(
          "id, profile_id, original_filename, document_date, category",
        )
        .eq("profile_id", id)
        .order("document_date", { ascending: false });
      documentsError = retry.error;
      documentsData = (retry.data ?? []).map((row) => ({
        ...row,
        title: null,
        record_id: null,
        mime_type: null,
      }));
    }
  }

  const healthMissing =
    profileResult.error?.code === "42703" ||
    profileResult.error?.code === "PGRST204";

  let profileRow = profileResult.data as {
    id: string;
    display_name: string;
    birth_date: string | null;
    idnp: string | null;
    notes: string | null;
    allergies?: string | null;
    chronic_conditions?: string | null;
    blood_type?: string | null;
    emergency_notes?: string | null;
  } | null;
  let profileError = healthMissing ? null : profileResult.error;

  if (healthMissing) {
    const retry = await supabase
      .from("profiles")
      .select("id, display_name, birth_date, idnp, notes")
      .eq("family_id", family.familyId)
      .eq("id", id)
      .maybeSingle();
    profileError = retry.error;
    profileRow = retry.data
      ? {
          ...(retry.data as {
            id: string;
            display_name: string;
            birth_date: string | null;
            idnp: string | null;
            notes: string | null;
          }),
          allergies: null,
          chronic_conditions: null,
          blood_type: null,
          emergency_notes: null,
        }
      : null;
  }

  let consultationsError = consultationsResult.error;
  let consultationsData = consultationsResult.data;
  if (
    consultationsError?.code === "42703" ||
    consultationsError?.code === "PGRST204"
  ) {
    const retry = await supabase
      .from("consultations")
      .select(
        "id, profile_id, source_document_id, consultation_date, doctor_name, summary",
      )
      .eq("profile_id", id)
      .order("consultation_date", { ascending: false });
    consultationsError = retry.error;
    consultationsData = (retry.data ?? []).map((row) => ({
      ...row,
      specialty: null,
    }));
  }

  const listError =
    profileError ??
    documentsError ??
    consultationsError ??
    labsResult.error ??
    connectionResult.error;
  if (listError || docsCard.error) {
    if (listError) {
      console.error("profilePage", listError.code);
    }
    return (
      <p role="alert" className="text-sm text-destructive">
        {docsCard.error ?? "Persoana nu a putut fi încărcată."}
      </p>
    );
  }

  const profile = profileRow
    ? {
        id: profileRow.id,
        display_name: profileRow.display_name,
        birth_date: profileRow.birth_date,
        idnp: profileRow.idnp,
        notes: profileRow.notes,
        allergies: profileRow.allergies ?? null,
        chronic_conditions: profileRow.chronic_conditions ?? null,
        blood_type: profileRow.blood_type ?? null,
        emergency_notes: profileRow.emergency_notes ?? null,
        ...((extrasResult.error ? null : extrasResult.data) as EmergencyExtras | null),
      }
    : null;
  if (!profile) {
    notFound();
  }

  const documents = (documentsData ?? []) as {
    id: string;
    profile_id: string;
    original_filename: string;
    document_date: string | null;
    category: string | null;
    title: string | null;
    record_id: string | null;
    mime_type: string | null;
  }[];

  const noteMeta = new Map(
    (noteMetaResult.error ? [] : (noteMetaResult.data ?? [])).map((row) => {
      const meta = row as { id: string; title: string | null; category: string | null };
      return [meta.id, { title: meta.title, category: meta.category }] as const;
    }),
  );

  return (
    <ProfileDetail
      profile={profile}
      documents={documents}
      consultations={((consultationsData ?? []) as {
        id: string;
        profile_id: string;
        source_document_id: string | null;
        consultation_date: string;
        doctor_name: string | null;
        specialty: string | null;
        summary: string | null;
      }[]).map((row) => ({ ...row, ...noteMeta.get(row.id) }))}
      labTests={(labsResult.data ?? []) as {
        id: string;
        profile_id: string;
        source_document_id: string | null;
        test_name: string;
        sample_date: string | null;
        result_value: number | string | null;
        result_text: string | null;
        unit: string | null;
        reference_min: number | string | null;
        reference_max: number | string | null;
        reference_text: string | null;
      }[]}
      insurances={docsCard.insurances}
      identityDocs={docsCard.identityDocs}
      driveConnected={Boolean(connectionResult.data)}
      canWrite={canWrite(family.role)}
      canEditRecords={Boolean(writer.familyId)}
      isAdmin={family.role === "admin"}
      health={health}
    />
  );
}
