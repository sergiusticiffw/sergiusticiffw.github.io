/** Rounded axis bounds and evenly spaced ticks covering [min, max]. */
export function niceScale(min: number, max: number, target = 4) {
  let low = Math.min(min, max);
  let high = Math.max(min, max);
  if (low === high) {
    const pad = Math.abs(low) * 0.1 || 1;
    low -= pad;
    high += pad;
  }
  const rough = (high - low) / Math.max(1, target);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / magnitude;
  const step =
    (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) *
    magnitude;
  const start = Math.floor(low / step) * step;
  const end = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  const count = Math.round((end - start) / step);
  for (let index = 0; index <= count; index += 1) {
    ticks.push(Number((start + index * step).toPrecision(12)));
  }
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
}

export function parseBloodPressure(value: string | null | undefined) {
  const match = value?.trim().match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
  if (!match) {
    return null;
  }
  return { systolic: Number(match[1]), diastolic: Number(match[2]) };
}
