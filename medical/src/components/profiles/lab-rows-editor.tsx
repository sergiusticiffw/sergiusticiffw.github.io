"use client";

import { Pencil, Sparkles, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  emptyLabTest,
  MAX_LAB_ROWS,
  type LabDraft,
} from "@/lib/validation/extraction";

type Row = LabDraft & { key: number; confirmed: boolean; proposed: boolean; open: boolean };

let nextKey = 1;

function newRow(): Row {
  return { ...emptyLabTest(), key: nextKey++, confirmed: true, proposed: false, open: true };
}

function strip(row: Row): LabDraft {
  return {
    testName: row.testName,
    category: row.category,
    sampleDate: row.sampleDate,
    result: row.result,
    unit: row.unit,
    reference: row.reference,
    laboratory: row.laboratory,
    notes: row.notes,
  };
}

function confirmedRows(rows: Row[]) {
  return rows.filter((row) => row.confirmed).map(strip);
}

/**
 * Lab values copied from the result. Rows proposed from the extracted text
 * start unconfirmed and are only saved once the person checks them.
 */
export function LabRowsEditor({
  onChange,
  proposals = [],
  standalone = false,
}: {
  onChange?: (rows: LabDraft[]) => void;
  proposals?: Partial<LabDraft>[];
  standalone?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    proposals.length > 0
      ? proposals.slice(0, MAX_LAB_ROWS).map((proposal) => ({
          ...emptyLabTest(),
          ...proposal,
          key: nextKey++,
          confirmed: false,
          proposed: true,
          open: false,
        }))
      : [newRow()],
  );
  const groupId = useId();
  const proposed = rows.filter((row) => row.proposed);
  const allConfirmed = proposed.every((row) => row.confirmed);

  function update(next: Row[]) {
    setRows(next);
    onChange?.(confirmedRows(next));
  }

  function patch(key: number, field: keyof LabDraft, value: string) {
    update(
      rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );
  }

  const serialised = JSON.stringify(confirmedRows(rows));

  return (
    <fieldset
      className={`flex flex-col gap-3 ${standalone ? "" : "rounded-lg border px-3 py-3"}`}
    >
      <legend className={standalone ? "sr-only" : "px-1 text-sm font-medium"}>
        {standalone ? "Valori din analize" : "Valori din analize (opțional)"}
      </legend>
      <p className="text-sm text-muted-foreground">
        Copiază exact ce scrie pe rezultat. Valorile nu sunt interpretate. Cu ele
        poți vedea evoluția în timp.
      </p>
      {proposed.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <p className="flex items-start gap-2">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>
              {proposed.length === 1 ? "Am găsit o valoare" : `Am găsit ${proposed.length} valori`} în
              text. Verifică-le și bifează-le pe cele corecte. Se salvează doar
              rândurile confirmate.
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            className="sm:w-fit"
            onClick={() =>
              update(
                rows.map((row) =>
                  row.proposed ? { ...row, confirmed: !allConfirmed } : row,
                ),
              )
            }
          >
            {allConfirmed ? "Debifează tot" : "Confirmă toate"}
          </Button>
        </div>
      ) : null}
      <input type="hidden" name="labRows" value={serialised} />
      <ul className="flex flex-col gap-3">
        {rows.map((row, index) => {
          const base = `${groupId}-${index}`;
          return (
            <li
              key={row.key}
              className={`flex flex-col gap-2 rounded-lg border p-3 ${
                row.proposed && row.confirmed
                  ? "border-primary/50 bg-primary/5"
                  : "border-transparent bg-muted/40"
              }`}
            >
              {row.proposed ? (
                <div className="flex items-center gap-1">
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm font-medium">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-primary"
                      checked={row.confirmed}
                      onChange={(event) =>
                        update(
                          rows.map((item) =>
                            item.key === row.key
                              ? { ...item, confirmed: event.target.checked }
                              : item,
                          ),
                        )
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words">{row.testName || "Analiză"}</span>
                      <span className="block font-normal text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          {row.result} {row.unit}
                        </span>
                        {row.reference ? ` · ref. ${row.reference}` : ""}
                      </span>
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0"
                    aria-expanded={row.open}
                    aria-label={`Modifică ${row.testName || "analiza"}`}
                    onClick={() =>
                      setRows(rows.map((item) => (item.key === row.key ? { ...item, open: !item.open } : item)))
                    }
                  >
                    <Pencil aria-hidden />
                  </Button>
                </div>
              ) : null}
              {row.open ? (
                <>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${base}-name`}>
                      Analiza {rows.length > 1 ? index + 1 : ""}
                    </Label>
                    <Input
                      id={`${base}-name`}
                      value={row.testName}
                      maxLength={200}
                      autoComplete="off"
                      placeholder="ex. Hemoglobină"
                      onChange={(event) =>
                        patch(row.key, "testName", event.target.value)
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${base}-result`}>Rezultat</Label>
                      <Input
                        id={`${base}-result`}
                        value={row.result}
                        maxLength={500}
                        autoComplete="off"
                        inputMode="decimal"
                        onChange={(event) =>
                          patch(row.key, "result", event.target.value)
                        }
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${base}-unit`}>Unitate</Label>
                      <Input
                        id={`${base}-unit`}
                        value={row.unit}
                        maxLength={40}
                        autoComplete="off"
                        placeholder="g/dL"
                        onChange={(event) =>
                          patch(row.key, "unit", event.target.value)
                        }
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${base}-ref`}>Interval de referință</Label>
                    <Input
                      id={`${base}-ref`}
                      value={row.reference}
                      maxLength={200}
                      autoComplete="off"
                      placeholder="ex. 12 - 16"
                      onChange={(event) =>
                        patch(row.key, "reference", event.target.value)
                      }
                    />
                  </div>
                  {rows.length > 1 || row.proposed ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-fit text-muted-foreground"
                      onClick={() => update(rows.filter((item) => item.key !== row.key))}
                    >
                      <Trash2 aria-hidden />
                      Șterge rândul
                    </Button>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {rows.length < MAX_LAB_ROWS ? (
        <Button
          type="button"
          variant="outline"
          className="w-fit"
          onClick={() => update([...rows, newRow()])}
        >
          Adaugă altă analiză
        </Button>
      ) : null}
    </fieldset>
  );
}
