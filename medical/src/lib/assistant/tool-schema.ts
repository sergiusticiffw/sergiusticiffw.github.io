/** Shared tool declarations (no server-only — safe for unit tests). */

export const CONTEXT_TOOL = "get_medical_context";

export type JsonSchema = {
  type: "object" | "array" | "string" | "integer" | "number" | "boolean";
  description?: string;
  enum?: string[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
};

export type ToolDeclaration = {
  name: string;
  description: string;
  parameters: JsonSchema;
};

const PROFILE = { type: "string" as const, description: "Numele persoanei, parțial" };
const FROM = { type: "string" as const, description: "Data de început, YYYY-MM-DD" };
const TO = { type: "string" as const, description: "Data de sfârșit, YYYY-MM-DD" };
const LIMIT = { type: "integer" as const, description: "Număr maxim de rezultate" };
const OFFSET = { type: "integer" as const, description: "Câte rezultate se sar, pentru paginare" };

export const TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: CONTEXT_TOOL,
    description:
      "Apelează primul. Returnează data de azi, persoanele, rezumatul pe persoană (număr de înregistrări, prima și ultima dată, categorii disponibile), numele analizelor și dacă listele de sănătate sunt disponibile.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "search_records",
    description:
      "Caută în dosar după cuvinte medicale, persoană, medic, clinică, categorie și interval de date. Folosește înainte să afirmi că o informație există. Pentru o lună/an folosește from/to YYYY-MM-DD și lasă query gol.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Cuvinte medicale din întrebare (simptom, analiză, medic). Fără lună/an și fără „rapoarte/documente”. Gol pentru listă pe interval.",
        },
        profile: PROFILE,
        category: {
          type: "string",
          description:
            "Categorie opțională: Analiză, Consultație, Investigație, Rețetă, Internare / Externare, Trimitere, Urgență",
        },
        doctor: { type: "string", description: "Numele medicului, parțial" },
        clinic: { type: "string", description: "Numele clinicii sau laboratorului, parțial" },
        from: FROM,
        to: TO,
        limit: LIMIT,
        offset: OFFSET,
      },
    },
  },
  {
    name: "read_record",
    description:
      "Citește înregistrările găsite: câmpuri, bloc structurat (consultație, rețetă, investigație, internare), analize cu interval și text scanat. Trimite ids, maxim 10 odată.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id-ul unei înregistrări" },
        ids: {
          type: "array",
          items: { type: "string" },
          description: "Id-urile înregistrărilor găsite, maxim 10",
        },
      },
    },
  },
  {
    name: "compare_labs",
    description:
      "Compară aceeași analiză în timp: valori, unități, intervale pe laborator, valoarea anterioară, variație procentuală când unitatea coincide și tendință. Nu pune diagnostic.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Numele analizei (ex. hemoglobină, glicemie, TSH)",
        },
        profile: PROFILE,
        from: FROM,
        to: TO,
        limit: LIMIT,
      },
      required: ["query"],
    },
  },
  {
    name: "read_health_card",
    description:
      "Citește cardul de urgență: alergii cu statut documented/none_known/unknown, boli cronice ca text notat, medicamente din card, grup sanguin, medic de familie și contact de urgență.",
    parameters: {
      type: "object",
      properties: {
        profile: {
          type: "string",
          description: "Numele persoanei; gol = toate cardurile din dosar",
        },
      },
    },
  },
  {
    name: "get_medical_timeline",
    description:
      "Istoric cronologic pe persoană: documente, consultații, analize, rețete, investigații, internări, programări, vaccinuri și măsurători. Filtrează după dată și paginează. Fiecare rând are id-ul sursei.",
    parameters: {
      type: "object",
      properties: {
        profile: PROFILE,
        category: { type: "string", description: "Categorie sau tip: Analiză, Consultație, Programare, Vaccin, Măsurătoare" },
        from: FROM,
        to: TO,
        limit: LIMIT,
        offset: OFFSET,
      },
    },
  },
  {
    name: "get_active_medications",
    description:
      "Medicamentele din lista structurată care nu au dată de oprire trecută. Include doză, schemă, date și sursă. Separă istoricul și rețetele. Nu deduce tratament activ dintr-o rețetă veche.",
    parameters: {
      type: "object",
      properties: { profile: PROFILE },
    },
  },
  {
    name: "get_lab_anomalies",
    description:
      "Analizele a căror valoare numerică este în afara intervalului salvat pe acea analiză. Returnează valoare, unitate, interval, dată, laborator, rezultatul anterior și tendința. Nu convertește unități și nu pune diagnostic.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Numele analizei, opțional" },
        profile: PROFILE,
        from: FROM,
        to: TO,
        limit: LIMIT,
        offset: OFFSET,
      },
    },
  },
  {
    name: "get_upcoming_medical_tasks",
    description:
      "Programări viitoare nefinalizate, scadențe de vaccin notate (next_due_on) și recomandări scrise la consultații. Fiecare element este documented, cu sursă și dată. Nu generează sugestii noi.",
    parameters: {
      type: "object",
      properties: {
        profile: PROFILE,
        from: FROM,
        to: TO,
        limit: LIMIT,
        offset: OFFSET,
      },
    },
  },
  {
    name: "find_related_records",
    description:
      "Găsește înregistrările legate de un id prin documentul sursă, paginile atașate, consultația sau analizele de pe același document. Poate adăuga și rânduri din aceeași zi, marcate same_date.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id-ul documentului, consultației, analizei sau rândului de sănătate" },
      },
      required: ["id"],
    },
  },
  {
    name: "get_preventive_care_status",
    description:
      "Vaccinurile notate în dosar, cu dată, doză și next_due_on. Dacă lista e goală, statutul este undocumented. Nu presupune că un vaccin lipsă nu a fost făcut și nu compară cu un calendar oficial.",
    parameters: {
      type: "object",
      properties: { profile: PROFILE },
    },
  },
];

function geminiType(type: JsonSchema["type"]) {
  return type.toUpperCase();
}

function toGeminiSchema(schema: JsonSchema): Record<string, unknown> {
  return {
    type: geminiType(schema.type),
    ...(schema.description ? { description: schema.description } : {}),
    ...(schema.enum ? { enum: schema.enum } : {}),
    ...(schema.items ? { items: toGeminiSchema(schema.items) } : {}),
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([key, value]) => [
              key,
              toGeminiSchema(value),
            ]),
          ),
        }
      : {}),
    ...(schema.required ? { required: schema.required } : {}),
  };
}

export function geminiDeclarations() {
  return TOOL_DECLARATIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: toGeminiSchema(tool.parameters),
  }));
}

export function findTool(name: string) {
  return TOOL_DECLARATIONS.find((tool) => tool.name === name) ?? null;
}
