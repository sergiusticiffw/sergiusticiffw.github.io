import "server-only";

import { answerMedicalQuestion } from "@/lib/assistant/chat";
import {
  loadAccessibleProfiles,
  loadMedicalCatalog,
  parsePeriodHints,
} from "@/lib/assistant/catalog";
import { isKnownModel } from "@/lib/assistant/models";
import type { AssistantResult, AssistantTurn } from "@/lib/assistant/types";
import { getAiRuntime, nextGeminiReset } from "@/lib/assistant/usage";
import { getFamilyAccess } from "@/lib/auth";
import { formatDurationUntil } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

function quotaErrorMessage(base: string) {
  const runtime = getAiRuntime();
  const now = Date.now();
  const soonest = Object.values(runtime.cooldowns)
    .filter((until) => until > now)
    .sort((left, right) => left - right)[0];
  const until = soonest ?? nextGeminiReset().getTime();
  const wait = formatDurationUntil(until, now);
  if (/limită|quota|429/i.test(base)) {
    return `Limita Gemini a fost atinsă. Reîncearcă în ~${wait} (reset zilnic pe fusul Gemini).`;
  }
  return base;
}

export async function askMedicalAssistant(
  messages: AssistantTurn[],
  preferModel?: string,
  profileScope?: string | null,
  signal?: AbortSignal,
  recordId?: string | null,
): Promise<AssistantResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { error: "Cheia Gemini lipsește de pe server." };
  }

  const turns = messages
    .slice(-8)
    .filter(
      (message) =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.text === "string",
    )
    .map((message) => ({
      role: message.role,
      text: message.text.trim().slice(0, 2000),
    }))
    .filter((message) => message.text.length > 0);

  const last = turns.at(-1);
  if (!last || last.role !== "user") {
    return { error: "Scrie o întrebare." };
  }

  try {
    const family = await getFamilyAccess();
    if (!family.familyId) {
      return { error: family.error ?? "Familia nu a putut fi încărcată." };
    }

    const supabase = await createClient();
    const period = parsePeriodHints(last.text);
    const scope = profileScope?.trim() ?? "";
    let scopeId: string | null = null;
    if (scope) {
      const loaded = await loadAccessibleProfiles(supabase, family.familyId);
      const rows = loaded.people.map((person) => ({
        id: person.id,
        display_name: person.display_name,
      }));
      const needle = scope.toLocaleLowerCase("ro");
      const match =
        rows.find((row) => row.id === scope) ??
        rows.find((row) => row.display_name.toLocaleLowerCase("ro") === needle) ??
        rows.find((row) => row.display_name.toLocaleLowerCase("ro").includes(needle));
      if (!match) {
        return { error: "Persoana aleasă nu mai este disponibilă." };
      }
      scopeId = match.id;
    }

    // RLS on the user's client decides whether this record is visible.
    const pinned =
      recordId && /^[0-9a-f-]{36}$/i.test(recordId) ? recordId : null;
    const catalog = await loadMedicalCatalog(supabase, family.familyId, period, {
      profileId: scopeId,
      question: last.text,
      recordId: pinned,
    });
    if (catalog.error) {
      return { error: catalog.error };
    }
    const { people, records } = catalog;
    const focus = pinned ? records.find((record) => record.id === pinned) : undefined;
    if (pinned && !focus) {
      return { error: "Documentul ales nu mai este disponibil." };
    }

    const result = await answerMedicalQuestion({
      apiKey,
      familyId: family.familyId,
      supabase,
      profileId: scopeId,
      messages: turns,
      records,
      people,
      omitted: catalog.omitted ?? 0,
      focus,
      preferModel:
        preferModel && isKnownModel(preferModel) ? preferModel : undefined,
      signal,
    });
    return {
      answer: result.answer,
      sources: result.sources,
      ...(result.model ? { model: result.model } : {}),
    };
  } catch (error) {
    if (signal?.aborted) {
      return { error: "Anulat." };
    }
    console.error(
      "askMedicalAssistant",
      error instanceof Error ? error.message : "unknown",
    );
    const message =
      error instanceof Error
        ? quotaErrorMessage(error.message)
        : "Asistentul nu a putut consulta documentele.";
    return {
      error: message,
      failedModel:
        error &&
        typeof error === "object" &&
        "failedModel" in error &&
        typeof error.failedModel === "string"
          ? error.failedModel
          : undefined,
      quota:
        /limită Gemini|quota/i.test(message)
          ? {
              until: Object.values(getAiRuntime().cooldowns).sort(
                (left, right) => left - right,
              )[0] ?? nextGeminiReset().getTime(),
              resetAt: nextGeminiReset().toISOString(),
            }
          : undefined,
    };
  }
}
