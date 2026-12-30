import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { CatalogPerson, CatalogRecord } from "./catalog";
import { polishAnswer } from "./format-answer";
import { AI_MODELS } from "./models";
import {
  executeTool,
  geminiDeclarations,
  type ToolRuntime,
} from "./tools";
import type { AssistantSource } from "./types";
import {
  getModelCooldown,
  isDailyQuota,
  isModelUnavailable,
  markModelUnavailable,
  nextGeminiReset,
  parseRetryDelay,
  peekLastFailed,
  quotaFromDetails,
  recordAiLimit,
  recordAiQuestion,
  recordAiRequest,
  rememberSkip,
  setModelCooldown,
} from "./usage";

const MAX_ROUNDS = 5;
const MAX_MODELS = 4;
const REQUEST_MS = 12_000;
const BUDGET_MS = 40_000;
const COOLDOWN_MS = 60_000;
const SKIP_SIGNATURE = "skip_thought_signature_validator";

type ChatTurn = { role: "user" | "assistant"; text: string };

type Part = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
};

type Content = { role: "user" | "model"; parts: Part[]; model?: string };

const declarations = geminiDeclarations();

function systemInstruction(
  count: number,
  people: CatalogPerson[],
  omitted: number,
  focus?: CatalogRecord,
) {
  const names = people.map((person) => person.display_name).filter(Boolean);
  return [
    "Ești asistentul medical al dosarului de familie.",
    "Răspunzi în română, scurt și clar.",
    "Începe direct cu informația. Fără salut, fără „Sigur”, fără „Iată ce am găsit”.",
    "Formatează răspunsul curat: paragrafe scurte; liste cu - pentru mai multe înregistrări sau valori; ## doar pentru un titlu de secțiune; **evidențiere** doar pentru nume, date și valori.",
    "Fără tabele, fără blocuri de cod, fără emoji, fără IDNP.",
    "Nu inventa analize, valori, medici, clinici sau date. Dacă nu găsești nimic, spune asta.",
    "Apelează get_medical_context la început, apoi caută cu search_records. Dacă sunt rezultate, citește-le cu read_record.",
    "Pentru evoluția unei analize folosește compare_labs. Pentru valori în afara intervalului folosește get_lab_anomalies.",
    "Pentru alergii, boli cronice, medicamente din card sau grup sanguin folosește read_health_card.",
    "Pentru istoric cronologic folosește get_medical_timeline. Pentru tratament curent folosește get_active_medications; nu trata o rețetă veche ca medicament activ.",
    "Pentru programări, scadențe de vaccin și recomandări notate folosește get_upcoming_medical_tasks.",
    "Pentru vaccinurile din dosar folosește get_preventive_care_status. Lipsa unei înregistrări nu înseamnă că vaccinul nu a fost făcut.",
    "Pentru documente legate de același act folosește find_related_records.",
    "Pentru întrebări pe lună/an (ex. octombrie 2024), folosește from/to ca YYYY-MM-DD și lasă query gol sau fără numele lunii — datele din dosar sunt ISO, nu „octombrie”.",
    "„Rapoarte/documente/înregistrări” înseamnă tot dosarul din interval, nu un cuvânt de căutat în text.",
    "Poți filtra cu category: Analiză, Consultație, Investigație, Rețetă, Internare / Externare, Trimitere.",
    "Dacă un tool întoarce ambiguous/candidates, întreabă clar despre cine e vorba — nu amesteca persoanele.",
    "Ai câmpurile din dosar (persoană, dată, titlu, categorie, medic, clinică, rezumat, analize), cardul de urgență și textul scanat salvat pe înregistrare. Nu ai fișierul original.",
    "Când citezi, menționează persoana, data și titlul. Nu adăuga secțiune Surse — aplicația o atașează automat.",
    "Nu pui diagnostice și nu înlocuiești un medic.",
    names.length > 0 ? `Persoane în dosar: ${names.join(", ")}.` : "",
    `Ai acces acum la ${count} înregistrări.`,
    omitted > 0
      ? `Alte ${omitted} înregistrări mai vechi nu au fost încărcate pentru această întrebare. Dacă răspunsul ar putea depinde de ele, spune utilizatorului să precizeze anul sau un termen mai exact.`
      : "",
    focus
      ? `Utilizatorul întreabă despre documentul cu id ${focus.id} („${focus.title}”). Citește-l primul cu read_record și răspunde în principal despre el.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function asSource(record: CatalogRecord): AssistantSource {
  return {
    id: record.id,
    title: record.title,
    date: record.date,
    profile: record.profileName,
    href: record.href,
  };
}

async function runTool(
  runtime: ToolRuntime,
  name: string,
  args: Record<string, unknown>,
  cited: Map<string, AssistantSource>,
) {
  const outcome = await executeTool(runtime, name, args);
  for (const source of outcome.sources) {
    cited.set(source.id, source);
  }
  return outcome.result;
}

function contentsFor(contents: Content[], model: string) {
  return contents.map(({ model: author, ...content }) =>
    author && author !== model
      ? {
          ...content,
          parts: content.parts.map((part) =>
            part.thoughtSignature
              ? { ...part, thoughtSignature: SKIP_SIGNATURE }
              : part,
          ),
        }
      : content,
  );
}

function requestBodies(
  instruction: string,
  contents: Content[],
  withTools: boolean,
) {
  const shared = {
    systemInstruction: { parts: [{ text: instruction }] },
    contents,
    ...(withTools ? { tools: [{ functionDeclarations: declarations }] } : {}),
  };
  return [
    {
      ...shared,
      generationConfig: {
        maxOutputTokens: 4096,
        thinkingConfig: { thinkingLevel: "minimal" },
      },
    },
    {
      ...shared,
      generationConfig: { maxOutputTokens: 4096 },
    },
  ];
}

function pushUnique(target: string[], models: readonly string[]) {
  for (const model of models) {
    if (!target.includes(model)) {
      target.push(model);
    }
  }
}

function modelOrder(preferModel?: string) {
  const chat = AI_MODELS.chat;
  const lite = AI_MODELS.lite;
  const ordered: string[] = [];
  const liteIndex = preferModel
    ? (lite as readonly string[]).indexOf(preferModel)
    : -1;
  const chatIndex = preferModel
    ? (chat as readonly string[]).indexOf(preferModel)
    : -1;

  if (liteIndex > 0 || (liteIndex === 0 && chatIndex !== 0)) {
    pushUnique(ordered, lite.slice(liteIndex));
    pushUnique(ordered, chat);
    return ordered;
  }
  if (chatIndex > 0) {
    pushUnique(ordered, chat.slice(chatIndex));
    pushUnique(ordered, lite);
    return ordered;
  }

  pushUnique(ordered, [chat[0]]);
  pushUnique(ordered, lite);
  pushUnique(ordered, chat);
  return ordered;
}

function resumeFrom() {
  const failed = peekLastFailed();
  if (!failed) {
    return undefined;
  }
  const order = modelOrder();
  const index = order.indexOf(failed.model);
  if (index < 0) {
    return undefined;
  }
  return order[index + 1] ?? order[0];
}

function candidatesFor(preferModel?: string) {
  const start = preferModel || resumeFrom();
  const models = modelOrder(start).filter((model) => !isModelUnavailable(model));
  const now = Date.now();
  return {
    models,
    candidates: models
      .filter((model) => getModelCooldown(model) <= now)
      .slice(0, MAX_MODELS),
  };
}

type GeminiErrorDetail = {
  retryDelay?: string;
  violations?: {
    quotaId?: string;
    quotaMetric?: string;
    quotaValue?: string | number;
  }[];
};

async function rememberLimit(input: {
  familyId: string;
  model: string;
  status: number;
  message: string;
  details?: GeminiErrorDetail[];
}) {
  const retryAfterSeconds = parseRetryDelay(input.details, input.message);
  const daily = isDailyQuota(input.message, input.details);
  const quota = quotaFromDetails(input.message, input.details);
  const until = daily
    ? Math.max(
        nextGeminiReset().getTime(),
        Date.now() + (retryAfterSeconds ?? 60) * 1000,
      )
    : Date.now() + (retryAfterSeconds ?? COOLDOWN_MS / 1000) * 1000;
  rememberSkip(input.model);
  if (input.status === 429 || input.status === 503) {
    setModelCooldown(input.model, Math.max(until, Date.now() + COOLDOWN_MS));
  }
  await recordAiLimit(input.familyId, {
    model: input.model,
    at: Date.now(),
    until: Math.max(getModelCooldown(input.model), until),
    status: input.status,
    daily,
    retryAfterSeconds,
    quotaId: quota.quotaId,
    quotaLimit: quota.quotaLimit,
  });
}

async function generate(
  apiKey: string,
  familyId: string,
  instruction: string,
  contents: Content[],
  withTools: boolean,
  preferModel?: string,
  signal?: AbortSignal,
) {
  const { models, candidates } = candidatesFor(preferModel);
  if (models.length > 0 && candidates.length === 0) {
    throw new Error("Limita Gemini a fost atinsă. Încearcă din nou peste câteva minute.");
  }

  let lastStatus = 0;
  let lastModel = candidates[0];
  const deadline = Date.now() + BUDGET_MS;

  for (const model of candidates) {
    signal?.throwIfAborted();
    const remaining = deadline - Date.now();
    if (remaining < 1_000) {
      lastStatus = 504;
      break;
    }
    lastModel = model;
    for (const body of requestBodies(
      instruction,
      contentsFor(contents, model),
      withTools,
    )) {
      let response: Response;
      try {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            cache: "no-store",
            signal: signal
              ? AbortSignal.any([
                  signal,
                  AbortSignal.timeout(Math.min(REQUEST_MS, remaining)),
                ])
              : AbortSignal.timeout(Math.min(REQUEST_MS, remaining)),
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(body),
          },
        );
      } catch (error) {
        // The caller gave up (e.g. switched model): not a provider failure, so no cooldown.
        signal?.throwIfAborted();
        if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
          lastStatus = 504;
          await rememberLimit({
            familyId,
            model,
            status: 504,
            message: "timeout",
          });
          console.error("askMedicalAssistant", model, 504);
          break;
        }
        throw error;
      }

      const payload = (await response.json().catch(() => {
        signal?.throwIfAborted();
        return {};
      })) as {
        error?: { message?: string; details?: GeminiErrorDetail[] };
        promptFeedback?: { blockReason?: string };
        candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
        usageMetadata?: { totalTokenCount?: number };
      };

      if (response.ok) {
        if (payload.promptFeedback?.blockReason) {
          throw new Error("Gemini a refuzat întrebarea.");
        }
        const parts = payload.candidates?.[0]?.content?.parts ?? [];
        if (parts.length > 0) {
          await recordAiRequest({
            familyId,
            model,
            tokens: payload.usageMetadata?.totalTokenCount ?? 0,
          });
          return { parts, model };
        }
        lastStatus = 204;
        continue;
      }

      lastStatus = response.status;
      const message = payload.error?.message ?? "";
      console.error("askMedicalAssistant", model, response.status);
      if (/api key/i.test(message) || response.status === 401) {
        throw new Error("Cheia Gemini nu este validă.");
      }
      if (response.status === 403 || response.status === 404) {
        markModelUnavailable(model);
        await rememberLimit({
          familyId,
          model,
          status: response.status,
          message,
          details: payload.error?.details,
        });
        break;
      }
      if (response.status === 429 || response.status === 503) {
        await rememberLimit({
          familyId,
          model,
          status: response.status,
          message,
          details: payload.error?.details,
        });
        break;
      }
      if (response.status === 400) {
        continue;
      }
      await rememberLimit({
        familyId,
        model,
        status: response.status,
        message,
        details: payload.error?.details,
      });
      break;
    }
  }

  console.error("askMedicalAssistant", lastStatus, lastModel);
  const failed = Object.assign(
    new Error(
      lastStatus === 429
        ? "Limita Gemini a fost atinsă. Încearcă din nou peste câteva minute."
        : lastStatus === 504
          ? "Gemini nu a răspuns la timp. Încearcă din nou."
          : "Gemini nu a răspuns.",
    ),
    { failedModel: lastModel },
  );
  throw failed;
}

export async function answerMedicalQuestion(input: {
  apiKey: string;
  familyId: string;
  supabase: SupabaseClient;
  profileId?: string | null;
  messages: ChatTurn[];
  records: CatalogRecord[];
  people: CatalogPerson[];
  omitted?: number;
  focus?: CatalogRecord;
  preferModel?: string;
  signal?: AbortSignal;
}): Promise<{ answer: string; sources: AssistantSource[]; model?: string }> {
  await recordAiQuestion(input.familyId);
  const instruction = systemInstruction(
    input.records.length,
    input.people,
    input.omitted ?? 0,
    input.focus,
  );
  const contents: Content[] = input.messages.slice(-6).map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.text.slice(0, 2000) }],
  }));
  const cited = new Map<string, AssistantSource>();
  if (input.focus) {
    cited.set(input.focus.id, asSource(input.focus));
  }

  let model: string | undefined = input.preferModel;

  const finish = (text: string) => ({
    answer: polishAnswer(text || "Nu am găsit un răspuns în dosar."),
    sources: [...cited.values()].slice(0, 12),
    model,
  });

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    input.signal?.throwIfAborted();
    const step = await generate(
      input.apiKey,
      input.familyId,
      instruction,
      contents,
      true,
      model,
      input.signal,
    );
    model = step.model;
    const calls = step.parts.filter((part) => part.functionCall?.name);
    const text = step.parts
      .map((part) => (part.thought ? "" : part.text?.trim() ?? ""))
      .filter(Boolean)
      .join("\n\n");

    if (calls.length === 0) {
      return finish(text || "Nu am găsit un răspuns în dosar.");
    }

    contents.push({ role: "model", parts: step.parts, model: step.model });
    const runtime: ToolRuntime = {
      supabase: input.supabase,
      familyId: input.familyId,
      profileId: input.profileId,
    };
    const toolParts = [];
    for (const part of calls) {
      const call = part.functionCall!;
      toolParts.push({
        functionResponse: {
          ...(call.id ? { id: call.id } : {}),
          name: call.name,
          response: await runTool(runtime, call.name, call.args ?? {}, cited),
        },
      });
    }
    contents.push({
      role: "user",
      parts: toolParts,
    });

    if (text && round === MAX_ROUNDS - 1) {
      return finish(text);
    }
  }

  input.signal?.throwIfAborted();
  const finalStep = await generate(
    input.apiKey,
    input.familyId,
    instruction,
    contents,
    false,
    model,
    input.signal,
  );
  model = finalStep.model;
  const text = finalStep.parts
    .map((part) => (part.thought ? "" : part.text?.trim() ?? ""))
    .filter(Boolean)
    .join("\n\n");
  return finish(text || "Nu am putut încheia consultarea dosarului.");
}
