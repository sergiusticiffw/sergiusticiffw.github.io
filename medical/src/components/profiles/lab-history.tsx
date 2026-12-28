"use client";

import Link from "next/link";
import { useId, useMemo, useState, type PointerEvent } from "react";

import { DisclosureChevron } from "@/components/ui/disclosure-chevron";
import { niceScale } from "@/lib/chart-scale";

import { formatBirthDate, formatShortDate } from "@/lib/format";
import {
  buildLabSeries,
  compareToReference,
  type LabPoint,
  type LabResultRow,
  type LabSeries,
} from "@/lib/labs";

const COMPARISON_LABEL = {
  below: "sub intervalul din document",
  above: "peste intervalul din document",
  within: "în intervalul din document",
} as const;

function valueLabel(point: LabPoint, unit: string) {
  const base = point.value !== null ? String(point.value) : (point.text ?? "—");
  return unit ? `${base} ${unit}` : base;
}

function referenceLabel(point: LabPoint) {
  if (point.referenceText) {
    return point.referenceText;
  }
  if (point.referenceMin !== null && point.referenceMax !== null) {
    return `${point.referenceMin} - ${point.referenceMax}`;
  }
  return "—";
}

const WIDTH = 340;
const HEIGHT = 180;
const PAD = { left: 40, right: 14, top: 12, bottom: 28 };

/**
 * Plain SVG trend. Values keep their original unit and the same data is
 * available as a table below the chart. Tapping picks the nearest point.
 */
export function LabTrendChart({
  series,
  secondary,
  labels,
}: {
  series: LabSeries;
  /** Second line on the same axis, matched by recordId (e.g. diastolic). */
  secondary?: Map<string, number>;
  labels?: [string, string];
}) {
  const titleId = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const numeric = series.points
    .filter((point) => point.value !== null && point.date)
    .map((point) => ({ ...point, value: point.value as number }))
    .sort((left, right) => (left.date as string).localeCompare(right.date as string));

  if (numeric.length < 2) {
    return null;
  }

  const latest = numeric[numeric.length - 1];
  const bandMin = latest.referenceMin;
  const bandMax = latest.referenceMax;
  const second = numeric.map((point) => secondary?.get(point.recordId) ?? null);
  const domainValues = [
    ...numeric.map((point) => point.value),
    ...second.filter((value): value is number => value !== null),
    ...(bandMin !== null ? [bandMin] : []),
    ...(bandMax !== null ? [bandMax] : []),
  ];
  const scale = niceScale(Math.min(...domainValues), Math.max(...domainValues));
  const low = scale.min;
  const high = scale.max;

  const times = numeric.map((point) =>
    new Date(`${point.date}T00:00:00Z`).getTime(),
  );
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const span = maxTime - minTime || 1;
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (time: number) => PAD.left + ((time - minTime) / span) * plotWidth;
  const y = (value: number) =>
    PAD.top + (1 - (value - low) / (high - low)) * plotHeight;

  const line = (values: (number | null)[]) =>
    values
      .map((value, index) =>
        value === null ? null : `${x(times[index]).toFixed(1)},${y(value).toFixed(1)}`,
      )
      .filter(Boolean)
      .map((point, index) => `${index === 0 ? "M" : "L"}${point}`)
      .join(" ");
  const first = numeric[0];
  const summary = `Evoluția ${series.name}${series.unit ? ` în ${series.unit}` : ""}: ${numeric.length} valori, de la ${first.value} la ${latest.value}, între ${formatBirthDate(first.date as string)} și ${formatBirthDate(latest.date as string)}.`;
  const selected = Math.min(picked ?? numeric.length - 1, numeric.length - 1);
  const point = numeric[selected];
  const secondValue = second[selected];
  const shownValue =
    secondValue !== null
      ? `${point.value}/${secondValue}${series.unit ? ` ${series.unit}` : ""}`
      : valueLabel(point, series.unit);

  function pick(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    let best = 0;
    for (let index = 1; index < times.length; index += 1) {
      if (Math.abs(x(times[index]) - at) < Math.abs(x(times[best]) - at)) {
        best = index;
      }
    }
    setPicked(best);
  }

  return (
    <figure className="flex flex-col gap-1.5">
      <p aria-live="polite" className="flex items-baseline justify-between gap-2 rounded-lg bg-muted px-3 py-1.5 text-sm">
        <span className="text-muted-foreground">{formatShortDate(point.date)}</span>
        <span className="font-semibold">{shownValue}</span>
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full cursor-pointer touch-pan-y select-none"
        onPointerDown={pick}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse" || event.buttons > 0) pick(event);
        }}
      >
        <title id={titleId}>{summary}</title>
        {bandMin !== null || bandMax !== null ? (
          <rect
            x={PAD.left}
            width={plotWidth}
            y={y(bandMax ?? high)}
            height={Math.max(0, y(bandMin ?? low) - y(bandMax ?? high))}
            className="fill-success-soft"
          />
        ) : null}
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              className="stroke-border"
              strokeDasharray={tick === low ? undefined : "3 3"}
            />
            <text x={PAD.left - 6} y={y(tick) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">
              {tick}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={HEIGHT - 8} textAnchor="start" className="fill-muted-foreground text-[10px]">
          {formatShortDate(first.date)}
        </text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end" className="fill-muted-foreground text-[10px]">
          {formatShortDate(latest.date)}
        </text>
        <line
          x1={x(times[selected])}
          x2={x(times[selected])}
          y1={PAD.top}
          y2={HEIGHT - PAD.bottom}
          className="stroke-muted-foreground/50"
        />
        <path d={line(numeric.map((item) => item.value))} fill="none" strokeWidth={2} className="stroke-primary" />
        {secondary ? (
          <path d={line(second)} fill="none" strokeWidth={2} className="stroke-sky-600" />
        ) : null}
        {numeric.map((item, index) => (
          <g key={`${item.recordId}-${index}`}>
            <circle
              cx={x(times[index])}
              cy={y(item.value)}
              r={index === selected ? 6 : 3.5}
              className="fill-primary stroke-background"
              strokeWidth={1.5}
            />
            {second[index] !== null ? (
              <circle
                cx={x(times[index])}
                cy={y(second[index] as number)}
                r={index === selected ? 6 : 3.5}
                className="fill-sky-600 stroke-background"
                strokeWidth={1.5}
              />
            ) : null}
          </g>
        ))}
      </svg>
      {labels ? (
        <div className="flex gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" aria-hidden />
            {labels[0]}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-sky-600" aria-hidden />
            {labels[1]}
          </span>
        </div>
      ) : null}
      {bandMin !== null || bandMax !== null ? (
        <figcaption className="text-xs text-muted-foreground">
          Banda verde este intervalul de referință tipărit pe ultimul rezultat.
        </figcaption>
      ) : null}
    </figure>
  );
}

function SeriesCard({ series }: { series: LabSeries }) {
  const latest = series.points[0];
  const comparison = compareToReference(latest);

  return (
    <li className="rounded-xl border bg-card">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3 py-2 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-medium">
              {series.name}
            </span>
            <span className="block text-sm text-muted-foreground">
              {latest.date ? formatShortDate(latest.date) : "Fără dată"}
              {series.points.length > 1
                ? ` · ${series.points.length} valori`
                : ""}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-base font-semibold">
              {valueLabel(latest, series.unit)}
            </span>
            {comparison ? (
              <span className="block text-xs text-muted-foreground">
                {COMPARISON_LABEL[comparison]}
              </span>
            ) : null}
          </span>
          <DisclosureChevron />
        </summary>
        <div className="flex flex-col gap-3 border-t px-3 py-3">
          <LabTrendChart series={series} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Toate valorile pentru {series.name}
              </caption>
              <thead>
                <tr className="text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Data
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Valoare
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Interval din document
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    <span className="sr-only">Înregistrare</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {series.points.map((point, index) => (
                  <tr key={`${point.recordId}-${index}`} className="border-t">
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {point.date ? formatBirthDate(point.date) : "Fără dată"}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {valueLabel(point, series.unit)}
                    </td>
                    <td className="py-2 pr-3">{referenceLabel(point)}</td>
                    <td className="py-2">
                      <Link
                        href={`/records/${point.recordId}`}
                        className="inline-flex min-h-11 items-center underline underline-offset-4"
                      >
                        Deschide
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Valorile sunt afișate exact cum au fost introduse. Compararea cu
            intervalul din document nu este o interpretare medicală.
          </p>
        </div>
      </details>
    </li>
  );
}

export function LabHistory({ rows }: { rows: LabResultRow[] }) {
  const series = useMemo(() => buildLabSeries(rows), [rows]);
  if (series.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="lab-history-title"
      className="flex flex-col gap-3"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="lab-history-title" className="text-base font-semibold">
          Evoluția analizelor
        </h2>
        <p className="text-sm text-muted-foreground">
          {series.length === 1 ? "1 analiză" : `${series.length} analize`}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {series.map((item) => (
          <SeriesCard key={item.key} series={item} />
        ))}
      </ul>
    </section>
  );
}
