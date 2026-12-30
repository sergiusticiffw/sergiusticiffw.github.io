import type { JsonSchema } from "../assistant/tool-schema.ts";

export type { JsonSchema };

const MAX_STRING = 500;
const MAX_ITEMS = 200;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** First problem found, or null when `value` matches the tool's own schema. */
export function validateArgs(schema: JsonSchema, value: unknown, path = "arguments"): string | null {
  switch (schema.type) {
    case "object": {
      if (!isObject(value)) return `${path} must be an object`;
      const properties = schema.properties || {};
      for (const key of schema.required || []) {
        if (value[key] === undefined) return `${path}.${key} is required`;
      }
      for (const [key, item] of Object.entries(value)) {
        if (!Object.hasOwn(properties, key)) {
          return `${path}.${key.slice(0, 50)} is not a known parameter`;
        }
        const problem = validateArgs(properties[key], item, `${path}.${key}`);
        if (problem) return problem;
      }
      return null;
    }
    case "array": {
      if (!Array.isArray(value)) return `${path} must be an array`;
      if (value.length > MAX_ITEMS) return `${path} has more than ${MAX_ITEMS} items`;
      for (const [index, item] of value.entries()) {
        const problem = schema.items && validateArgs(schema.items, item, `${path}[${index}]`);
        if (problem) return problem;
      }
      return null;
    }
    case "string":
      if (typeof value !== "string") return `${path} must be a string`;
      if (value.length > MAX_STRING) return `${path} is longer than ${MAX_STRING} characters`;
      if (schema.enum && !schema.enum.includes(value)) {
        return `${path} must be one of: ${schema.enum.join(", ")}`;
      }
      return null;
    case "integer":
      return Number.isSafeInteger(value) ? null : `${path} must be an integer`;
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? null : `${path} must be a number`;
    case "boolean":
      return typeof value === "boolean" ? null : `${path} must be true or false`;
    default:
      return `${path} has an unsupported type`;
  }
}
