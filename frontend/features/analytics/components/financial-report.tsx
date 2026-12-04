"use client";

import { useEffect, useRef, useState } from "react";
import { FinancialReportPreview } from "@/features/analytics/components/financial-report-preview";
import {
  buildFinancialReport,
  financialReportFilename,
  REPORT_SECTION_IDS,
  REPORT_SECTIONS,
  reportCropNames,
  serializeFinancialReport,
  type FinancialReportData,
  type ReportSectionId,
} from "@/features/analytics/lib/financial-report";
import { api, getErrorMessage } from "@/shared/api/client";
import { listProfitShares } from "@/shared/api/resources";
import { ALL_CYCLES, buildCycleScope, type CycleSelection } from "@/shared/lib/cycle-scope";
import { cycleStatusLabel } from "@/shared/lib/cycles";
import { displayName } from "@/shared/lib/format";
import type { CycleProfitShare, User } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Download, FileText, Printer } from "@/shared/ui/icons";
import { Field, Select } from "@/shared/ui/input";
import { Logo } from "@/shared/ui/logo";
import { Modal } from "@/shared/ui/modal";

const outputLabels = {
  xlsx: "Download Excel",
  csv: "Download CSV",
  print: "Preview and Print",
} as const;
type ReportFormat = keyof typeof outputLabels;

function downloadReport(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchReportProfitShares(
  cycleId: number | undefined,
  branchId: number | undefined,
): Promise<CycleProfitShare[]> {
  if (cycleId) {
    return listProfitShares({ cycle_id: cycleId });
  }
  if (branchId) {
    const response = await api.get<CycleProfitShare[] | { data: CycleProfitShare[] }>(
      "/api/cycle-profit-shares",
      { params: { branch_id: branchId } },
    );
    return Array.isArray(response.data) ? response.data : (response.data.data ?? []);
  }
  return listProfitShares();
}

export function FinancialReport({
  source,
  user,
  branchId,
  dashboardSelection,
  disabled,
}: {
  source: Parameters<typeof buildCycleScope>[0];
  user: User;
  branchId?: number;
  dashboardSelection: CycleSelection;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<CycleSelection>(null);
  const [format, setFormat] = useState<ReportFormat>("xlsx");
  const [custom, setCustom] = useState(false);
  const [chosen, setChosen] = useState<ReportSectionId[]>(REPORT_SECTION_IDS);
  const [preview, setPreview] = useState<FinancialReportData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const logo = useRef<HTMLSpanElement>(null);

  useEffect(() => () => request.current?.abort(), []);

  const selectedSections = custom
    ? REPORT_SECTION_IDS.filter((id) => chosen.includes(id))
    : REPORT_SECTION_IDS;
  const validScope =
    selection === ALL_CYCLES
      ? source.cycles.length > 0
      : source.cycles.some((cycle) => cycle.id === selection);

  function showConfig() {
    setSelection(dashboardSelection);
    setFormat("xlsx");
    setCustom(false);
    setChosen(REPORT_SECTION_IDS);
    setError(null);
    setOpen(true);
  }

  async function generate() {
    if (disabled || busy || !validScope || !selectedSections.length) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const scope = buildCycleScope(source, selection);
      const shares = selectedSections.includes("shares")
        ? await fetchReportProfitShares(scope.selectedCycle?.id, branchId)
        : [];
      if (controller.signal.aborted) return;
      const reportOwner =
        user.company_name?.trim() ||
        user.managed_branch_name?.trim() ||
        displayName(user);
      const report = buildFinancialReport(scope, selectedSections, shares, reportOwner);
      if (format === "print") {
        setPreview(report);
        return;
      }
      let blob: Blob;
      if (format === "xlsx") {
        const { createFinancialWorkbook, workbookLogo } = await import(
          "@/features/analytics/lib/financial-workbook"
        );
        if (controller.signal.aborted) return;
        const bytes = await createFinancialWorkbook(report, workbookLogo(logo.current));
        blob = new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
      } else {
        blob = new Blob([serializeFinancialReport(report)], {
          type: "text/csv;charset=utf-8",
        });
      }
      if (controller.signal.aborted) return;
      downloadReport(blob, financialReportFilename(report, format));
      setOpen(false);
    } catch (reason: unknown) {
      if (!controller.signal.aborted) setError(getErrorMessage(reason));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={showConfig} disabled={disabled}>
        <FileText size={14} /> Export / Print Report
      </Button>
      <Modal
        open={open && !preview}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        dismissible={!busy}
        title="Export / Print Report"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={generate}
              loading={busy}
              disabled={disabled || !validScope || !selectedSections.length}
            >
              {format === "print" ? <Printer size={16} /> : <Download size={16} />}
              {outputLabels[format]}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {error ? (
            <Alert tone="error" title="Could not prepare the report">
              {error}
            </Alert>
          ) : null}
          <Field label="Report format">
            <Select
              aria-label="Report format"
              value={format}
              disabled={busy}
              onChange={(event) => setFormat(event.target.value as ReportFormat)}
            >
              <option value="xlsx">Excel (.xlsx) — Recommended</option>
              <option value="csv">CSV (.csv) — Raw data</option>
              <option value="print">Print Report / Save as PDF</option>
            </Select>
            <span ref={logo} hidden aria-hidden="true">
              <Logo compact />
            </span>
          </Field>
          <Field label="Production cycle scope">
            <Select
              aria-label="Production cycle scope"
              value={selection ?? ""}
              disabled={busy}
              onChange={(event) => {
                const value = event.target.value;
                setSelection(
                  value === ALL_CYCLES ? ALL_CYCLES : value ? Number(value) : null,
                );
              }}
            >
              <option value="">
                {source.cycles.length
                  ? "Choose a production cycle"
                  : "No production cycles available"}
              </option>
              {source.cycles.length > 0 ? (
                <option value={ALL_CYCLES}>
                  All accessible production cycles ({source.cycles.length})
                </option>
              ) : null}
              {source.cycles.map((cycle) => (
                <option key={cycle.id} value={cycle.id}>
                  #{cycle.id} · {reportCropNames(cycle)} · {cycleStatusLabel(cycle.status)}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="space-y-3" disabled={busy}>
            <legend className="mb-2 text-sm font-semibold text-stone-900">
              Report sections
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm">
                <input
                  type="radio"
                  name="financial-report-sections"
                  checked={!custom}
                  onChange={() => setCustom(false)}
                  className="accent-brand-700"
                />
                Export / Print Everything
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm">
                <input
                  type="radio"
                  name="financial-report-sections"
                  checked={custom}
                  onChange={() => setCustom(true)}
                  className="accent-brand-700"
                />
                Customize Report
              </label>
            </div>
            <p className="text-sm text-stone-500" aria-live="polite">
              {selectedSections.length} of {REPORT_SECTION_IDS.length} sections selected
            </p>
            {custom ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setChosen(REPORT_SECTION_IDS)}
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setChosen([])}
                  >
                    Deselect All
                  </Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {REPORT_SECTION_IDS.map((id) => (
                    <label
                      key={id}
                      className="flex items-center gap-2 rounded-xl border border-stone-200 p-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={chosen.includes(id)}
                        className="accent-brand-700"
                        onChange={(event) =>
                          setChosen(
                            event.target.checked
                              ? [...chosen, id]
                              : chosen.filter((current) => current !== id),
                          )
                        }
                      />
                      {REPORT_SECTIONS[id]}
                    </label>
                  ))}
                </div>
              </>
            ) : null}
          </fieldset>
        </div>
      </Modal>
      {preview ? (
        <FinancialReportPreview report={preview} onClose={() => setPreview(null)} />
      ) : null}
    </>
  );
}