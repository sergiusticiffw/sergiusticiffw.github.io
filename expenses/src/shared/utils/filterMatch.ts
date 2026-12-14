import { TransactionOrIncomeItem } from '@shared/type/types';

/**
 * Strip diacritics and lowercase for tolerant search
 * (e.g. "toplita" matches "Toplița").
 */
export const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** EN + RO labels keyed by category id — used only for text matching. */
export const CATEGORY_SEARCH_LABELS: Record<string, string[]> = {
  '1': ['Clothing', 'Îmbrăcăminte', 'Imbracaminte'],
  '2': ['Entertainment', 'Divertisment'],
  '3': ['Food', 'Mâncare', 'Mancare'],
  '4': ['Gifts', 'Cadouri'],
  '5': [
    'Household Items/Supplies',
    'Articole Casnice/Provizii',
    'Household',
    'Casnice',
  ],
  '6': ['Housing', 'Locuință', 'Locuinta'],
  '7': [
    'Medical / Healthcare',
    'Sănătate',
    'Sanatate',
    'Healthcare',
    'Medical',
  ],
  '8': ['Personal'],
  '9': ['Transportation', 'Transport'],
  '10': ['Utilities', 'Utilități', 'Utilitati'],
  '11': ['Travel', 'Călătorii', 'Calatorii'],
  '12': ['Family', 'Familie'],
  '13': ['Investment', 'Investiții', 'Investitii'],
};

/**
 * True when the transaction matches a free-text filter:
 * description, category label (EN/RO), or amount.
 */
export const matchesTextFilter = (
  item: Pick<TransactionOrIncomeItem, 'dsc' | 'cat' | 'sum'>,
  textFilter: string,
  extraCategoryLabels?: Array<{ value: string; label: string }>
): boolean => {
  const q = normalizeSearchText(textFilter.trim());
  if (!q) return true;

  if (item.dsc && normalizeSearchText(item.dsc).includes(q)) return true;

  const aliases = CATEGORY_SEARCH_LABELS[String(item.cat ?? '')] ?? [];
  for (const label of aliases) {
    if (normalizeSearchText(label).includes(q)) return true;
  }

  if (extraCategoryLabels) {
    const label = extraCategoryLabels.find((c) => c.value === item.cat)?.label;
    if (label && normalizeSearchText(label).includes(q)) return true;
  }

  const sumStr = String(item.sum ?? '');
  if (sumStr && normalizeSearchText(sumStr).includes(q)) return true;

  return false;
};
