export type ParsedLab = {
  testName: string;
  result: string;
  unit: string;
  reference: string;
};

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:%|fL|fl|pg|mm\/h|mm\/or[aă]|sec|s|UI|U|(?:10\^?\d+|x?10[³69]|mii|mil|mln)?\s?[\p{L}µμ%0-9^]*\/[\p{L}µμ0-9]+(?:\/[\p{L}0-9.]+)?)`;
const RANGE = String.raw`(?:[<>≤≥]=?\s*${NUM}|${NUM}\s*[-–—]\s*${NUM})`;

const LINE = new RegExp(
  String.raw`^(?<name>[\p{L}][\p{L}\p{N} ()\/.,+%'-]{1,60}?)\s*[:|]?\s+(?<result>[<>≤≥]?\s?${NUM})\s*(?<flag>[HLhl↑↓*])?\s*(?<unit>${UNIT})?\s*[(|]?\s*(?<range>${RANGE})?\s*[)|]?\s*(?<unit2>${UNIT})?\s*$`,
  "u",
);

// PDF exports often put the result first and glue the unit to the range:
// "13.7Hemoglobina g/dL11.5 - 13.5".
const GLUED_UNIT = String.raw`(?:%|fL|fl|pg|sec|UI|U|x?10\^\d+[\p{L}]*\/[\p{L}µμ]+|[\p{L}µμ]+\/(?:1[.,]73\s?m2?|[\p{L}µμ]+)(?:\/(?:1[.,]73\s?m2?|[\p{L}]+))?)`;
const RESULT_FIRST = new RegExp(
  String.raw`^(?<result>[<>≤≥]?${NUM})\s*(?<name>[\p{L}][\p{L}\p{N} ()\/.,+%#'-]{1,110}?)\s+(?<unit>${GLUED_UNIT})\s*(?<range>${RANGE})$`,
  "u",
);

const SKIP =
  /^(data|data nasterii|varsta|virsta|telefon|tel|idnp|cod|nr|pagina|pag|total|pret|suma|str|strada|adresa|ora|pacient|medic|dr|factura|bon)\b|^numar\s*(?:$|de (?:telefon|inregistrare|fisa|dosar|proba)|fisa|dosar|proba)/i;

/** Joins rows that a PDF wrapped: a lone result, then the name over 1-3 lines. */
function joinWrapped(lines: string[]) {
  const out: string[] = [];
  const lone = new RegExp(String.raw`^[<>≤≥]?${NUM}$`);
  const tail = new RegExp(String.raw`\s${GLUED_UNIT}\s*${RANGE}$`, "u");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (lone.test(line)) {
      const parts: string[] = [];
      let end = -1;
      for (let next = index + 1; next <= index + 3 && next < lines.length; next += 1) {
        const part = lines[next];
        if (!/^\p{L}/u.test(part)) break;
        const own = part.match(LINE)?.groups;
        if (own && (own.unit || own.unit2 || own.range)) break;
        parts.push(part);
        if (tail.test(part)) {
          end = next;
          break;
        }
      }
      if (end > 0) {
        out.push(`${line} ${parts.join(" ")}`);
        index = end;
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * Proposes lab rows from extracted text. A row needs a unit or a reference
 * range, so ordinary numbers in the text are not mistaken for results.
 */
export function parseLabText(text: string, limit = 40): ParsedLab[] {
  const rows: ParsedLab[] = [];
  const seen = new Set<string>();
  const lines = text
    .split(/\r?\n/)
    .map((raw) => raw.replace(/\t/g, " ").replace(/\s{2,}/g, " ").trim())
    .filter(Boolean);
  for (const line of joinWrapped(lines)) {
    if (line.length < 4 || line.length > 180) {
      continue;
    }
    const groups = (line.match(LINE) ?? line.match(RESULT_FIRST))?.groups;
    if (!groups) {
      continue;
    }
    const unit = (groups.unit ?? groups.unit2 ?? "").trim();
    const reference = (groups.range ?? "").trim();
    if (!unit && !reference) {
      continue;
    }
    const testName = groups.name.replace(/[\s:.,|-]+$/, "").trim();
    const key = fold(testName);
    if (testName.length < 2 || SKIP.test(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    rows.push({
      testName,
      result: groups.result.replace(/\s+/g, ""),
      unit: unit.slice(0, 40),
      reference,
    });
    if (rows.length >= limit) {
      break;
    }
  }
  return rows;
}
