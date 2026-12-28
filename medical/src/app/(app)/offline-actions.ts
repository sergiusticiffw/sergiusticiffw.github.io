"use server";

import { loadRecordsIndex } from "@/lib/assistant/catalog";
import { getFamilyAccess } from "@/lib/auth";
import { EMERGENCY_EXTRA_COLUMNS, type EmergencyExtras } from "@/lib/emergency";
import { formatShortDate } from "@/lib/format";
import { measurementLabel, type Measurement } from "@/lib/health-types";
import { loadFamilyPeople } from "@/lib/people";
import { createClient } from "@/lib/supabase/server";
import type { OfflineSnapshot } from "@/lib/offline/vault";

const RECENT_LIMIT = 10;

/**
 * Data for the optional offline copy: emergency fields and the titles of the
 * latest records. No files, no IDNP, no extracted document text.
 */
export async function loadOfflineSnapshot(): Promise<
  { snapshot: OfflineSnapshot } | { error: string }
> {
  const family = await getFamilyAccess();
  if (!family.familyId) {
    return { error: family.error ?? "Familia nu a putut fi încărcată." };
  }

  const [people, index] = await Promise.all([
    loadFamilyPeople(family.familyId),
    loadRecordsIndex(family.familyId),
  ]);
  if (people.error) {
    return { error: people.error };
  }

  const supabase = await createClient();
  const ids = people.people.map((person) => person.id);
  const [extras, weights] =
    ids.length > 0
      ? await Promise.all([
          supabase.from("profiles").select(`id, ${EMERGENCY_EXTRA_COLUMNS}`).in("id", ids),
          supabase
            .from("measurements")
            .select("profile_id, value, value_text, unit, measured_on")
            .in("profile_id", ids)
            .eq("kind", "weight")
            .order("measured_on", { ascending: false })
            .limit(200),
        ])
      : [null, null];
  const extraById = new Map(
    ((extras?.error ? [] : (extras?.data ?? [])) as unknown as (EmergencyExtras & { id: string })[]).map(
      (row) => [row.id, row],
    ),
  );
  const weightRows = (weights?.error ? [] : (weights?.data ?? [])) as (Measurement & {
    profile_id: string;
  })[];

  return {
    snapshot: {
      people: people.people.map((person) => {
        const extra: EmergencyExtras = extraById.get(person.id) ?? {};
        const weight = weightRows.find((row) => row.profile_id === person.id);
        return {
        noKnownAllergies: Boolean(extra.no_known_allergies),
        emergencyContactName: extra.emergency_contact_name ?? null,
        emergencyContactPhone: extra.emergency_contact_phone ?? null,
        familyDoctor: extra.family_doctor ?? null,
        familyDoctorPhone: extra.family_doctor_phone ?? null,
        weight: weight
          ? `${measurementLabel(weight)} · ${formatShortDate(weight.measured_on)}`
          : null,
        id: person.id,
        name: person.display_name,
        birthDate: person.birth_date,
        bloodType: person.blood_type,
        allergies: person.allergies,
        chronicConditions: person.chronic_conditions,
        emergencyNotes: person.emergency_notes,
        };
      }),
      recent: index.error
        ? []
        : index.records.slice(0, RECENT_LIMIT).map((record) => ({
            id: record.id,
            person: record.profileName,
            title: record.title,
            date: record.date,
            category: record.category,
          })),
    },
  };
}
