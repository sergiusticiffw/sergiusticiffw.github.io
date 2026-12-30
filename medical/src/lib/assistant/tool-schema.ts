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

export const TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: CONTEXT_TOOL,
    description:
      "Apelează primul într-o conversație. Returnează data de azi, persoanele din dosar, categoriile, numele analizelor și intervalele de date pe care le folosesc celelalte unelte.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "search_records",
    description:
      "Caută în tot dosarul: persoană, dată, titlu, medic, clinică, rezumat, analize, conținut extras. Apelează înainte să afirmi că o informație există. Pentru o lună/an folosește from/to ca YYYY-MM-DD și lasă query gol.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Cuvinte medicale din întrebare (simptom, analiză, medic). Fără lună/an și fără „rapoarte/documente”. Gol pentru listă pe interval.",
        },
        profile: { type: "string", description: "Numele persoanei, parțial" },
        category: {
          type: "string",
          description:
            "Categorie opțională: Analiză, Consultație, Investigație, Rețetă, Internare / Externare, Trimitere, Urgență",
        },
        from: {
          type: "string",
          description: "Data de început, YYYY-MM-DD (ex. 2024-10-01 pentru octombrie)",
        },
        to: {
          type: "string",
          description: "Data de sfârșit, YYYY-MM-DD (ex. 2024-10-31 pentru octombrie)",
        },
        limit: { type: "integer" },
      },
    },
  },
  {
    name: "read_record",
    description:
      "Citește câmpurile, analizele structurate și textul scanat pentru înregistrările găsite. Trimite ids cu toate id-urile, maxim 10 odată.",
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
      "Compară aceeași analiză în timp pe tot istoricul (valori, intervale de referință, laborator). Folosește pentru evoluție, trend, „cum a fost hemoglobina”.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Numele analizei (ex. hemoglobină, glicemie, TSH)",
        },
        profile: { type: "string", description: "Numele persoanei, parțial" },
        from: { type: "string", description: "Data de început, YYYY-MM-DD" },
        to: { type: "string", description: "Data de sfârșit, YYYY-MM-DD" },
        limit: { type: "integer" },
      },
      required: ["query"],
    },
  },
  {
    name: "read_health_card",
    description:
      "Citește cardul de urgență: alergii, boli cronice, medicamente, grup sanguin, medic de familie și contact de urgență. Folosește pentru întrebări despre alergii sau urgență.",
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
