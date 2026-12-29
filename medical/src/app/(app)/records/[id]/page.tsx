import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";

import { BackLink } from "@/components/layout/back-link";
import { PageFallback } from "@/components/layout/page-fallback";
import { PagePersonMarker } from "@/components/layout/page-person";
import { RecordDetail } from "@/components/records/record-detail";
import { getPageFamilyAccess, requireProfileWriter } from "@/lib/auth";
import { loadFamilyRecord } from "@/lib/records";

export const metadata = {
  title: "Înregistrare",
};

export const instant = false;

export default function RecordPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/records" label="Dosar" contextual />
      <Suspense fallback={<PageFallback label="Se încarcă înregistrarea…" />}>
        <RecordSection params={params} />
      </Suspense>
    </div>
  );
}

async function RecordSection({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const family = await getPageFamilyAccess();
  if (!family.familyId) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {family.error}
      </p>
    );
  }

  const loaded = await loadFamilyRecord(family.familyId, id);
  if (!loaded.error && !loaded.record) {
    notFound();
  }
  if (loaded.error || !loaded.record) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {loaded.error ?? "Înregistrarea nu a fost găsită."}
      </p>
    );
  }

  if (loaded.record.id !== id) {
    redirect(`/records/${loaded.record.id}`);
  }

  const writer = await requireProfileWriter(loaded.record.profileId);
  return (
    <>
      <PagePersonMarker path={`/records/${id}`} profileId={loaded.record.profileId} />
      <RecordDetail
        record={loaded.record}
        canEdit={Boolean(writer.familyId)}
      />
    </>
  );
}
