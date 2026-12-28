import { Suspense } from "react";

import { MedicalAssistant } from "@/components/assistant/medical-assistant";
import { PageFallback } from "@/components/layout/page-fallback";
import { loadRecordsIndex, suggestFromIndex } from "@/lib/assistant/catalog";
import { getPageFamilyAccess, getPageUser } from "@/lib/auth";

export const metadata = {
  title: "Asistent",
};

export const instant = false;

export const maxDuration = 60;

const genericSuggestions = [
  "Ce analize recente există în dosar?",
  "Ce consultații sunt în dosar?",
  "Rezumă ultimele documente.",
  "Compară analizele recente din dosar.",
];

export default function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string; record?: string }>;
}) {
  return (
    <div className="-mb-4 flex h-[calc(100dvh-3.5rem-1px-1rem-5rem-env(safe-area-inset-bottom))] min-h-80 flex-col sm:h-[calc(100dvh-3.5rem-1px-1.5rem-5rem-env(safe-area-inset-bottom))]">
      <Suspense fallback={<PageFallback label="Se încarcă asistentul…" />}>
        <AssistantSection searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AssistantSection({
  searchParams,
}: {
  searchParams: Promise<{ person?: string; record?: string }>;
}) {
  const params = await searchParams;
  const requestedPerson = params.person;
  const enabled = Boolean(process.env.GEMINI_API_KEY?.trim());
  if (!enabled) {
    return <MedicalAssistant enabled={false} suggestions={[]} />;
  }

  const user = await getPageUser();
  const family = await getPageFamilyAccess();
  if (!family.familyId) {
    return <MedicalAssistant enabled suggestions={[]} userId={user.id} />;
  }

  const index = await loadRecordsIndex(family.familyId);
  const fromDosar =
    !index.error && index.records.length > 0
      ? suggestFromIndex(index.records, index.people)
      : [];
  const suggestions = [
    ...fromDosar,
    ...genericSuggestions.filter(
      (prompt) =>
        !fromDosar.some(
          (item) => item.toLocaleLowerCase("ro") === prompt.toLocaleLowerCase("ro"),
        ),
    ),
  ].slice(0, 4);

  const record =
    typeof params.record === "string"
      ? index.records.find((item) => item.id === params.record)
      : undefined;

  return (
    <MedicalAssistant
      key={record?.id ?? "chat"}
      enabled
      userId={user.id}
      initialRecord={
        record
          ? { id: record.id, title: record.title, profileId: record.profileId }
          : undefined
      }
      initialPersonId={
        record?.profileId ??
        (typeof requestedPerson === "string" ? requestedPerson : undefined)
      }
      suggestions={suggestions}
      people={index.people.map((person) => ({
        id: person.id,
        display_name: person.display_name,
      }))}
    />
  );
}
