import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WorkspaceFindingRow } from "@/lib/dashboard-stats";
import {
  POST_QUANTUM_IMPACT_LABEL,
  POST_QUANTUM_IMPACT_ORDER,
  SOURCE_SCOPE_LABEL,
  SOURCE_SCOPE_ORDER,
  type PostQuantumImpactKey,
  type SourceScopeKey,
} from "@/lib/dimension-display";
import {
  FINDING_WORKFLOW_STATUS_OPTIONS,
  normalizeFindingStatus,
} from "@/lib/finding-status";
import { PQC_LABEL_ORDER, normalizePqcLabelFromFinding, pqcLabelDisplay } from "@/lib/pqc-label";
import { PRIORITY_FILTER_ORDER, displayPriorityForFinding } from "@/lib/priority";
import { displaySeverity, severityLabel } from "@/lib/severity";
import { cn } from "cn";

export const WORKSPACE_FINDING_FILTER_ALL = "all";

export type WorkspaceFindingColumnFilters = {
  priority: string;
  severity: string;
  pqc: string;
  status: string;
  sourceScope: string;
  postQuantumImpact: string;
};

const INITIAL_FILTERS: WorkspaceFindingColumnFilters = {
  priority: WORKSPACE_FINDING_FILTER_ALL,
  severity: WORKSPACE_FINDING_FILTER_ALL,
  pqc: WORKSPACE_FINDING_FILTER_ALL,
  status: WORKSPACE_FINDING_FILTER_ALL,
  sourceScope: WORKSPACE_FINDING_FILTER_ALL,
  postQuantumImpact: WORKSPACE_FINDING_FILTER_ALL,
};

const SEVERITY_FILTER_ORDER = ["critical", "high", "medium", "low", "info"] as const;

function normalizePostQuantumImpactKey(
  raw: string | null | undefined,
): PostQuantumImpactKey | null {
  const s = raw?.trim().toLowerCase();
  if (s && (POST_QUANTUM_IMPACT_ORDER as readonly string[]).includes(s)) {
    return s as PostQuantumImpactKey;
  }
  return null;
}

function normalizeSourceScopeKey(raw: string | null | undefined): SourceScopeKey | null {
  const s = raw?.trim().toLowerCase();
  if (s && (SOURCE_SCOPE_ORDER as readonly string[]).includes(s)) {
    return s as SourceScopeKey;
  }
  return null;
}

export function useWorkspaceFindingColumnFilters() {
  const [filters, setFilters] = useState<WorkspaceFindingColumnFilters>(INITIAL_FILTERS);

  const setPriority = useCallback((priority: string) => {
    setFilters((f) => ({ ...f, priority }));
  }, []);
  const setSeverity = useCallback((severity: string) => {
    setFilters((f) => ({ ...f, severity }));
  }, []);
  const setPqc = useCallback((pqc: string) => {
    setFilters((f) => ({ ...f, pqc }));
  }, []);
  const setStatus = useCallback((status: string) => {
    setFilters((f) => ({ ...f, status }));
  }, []);
  const setSourceScope = useCallback((sourceScope: string) => {
    setFilters((f) => ({ ...f, sourceScope }));
  }, []);
  const setPostQuantumImpact = useCallback((postQuantumImpact: string) => {
    setFilters((f) => ({ ...f, postQuantumImpact }));
  }, []);

  const reset = useCallback(() => setFilters(INITIAL_FILTERS), []);

  const active = useMemo(
    () =>
      filters.priority !== WORKSPACE_FINDING_FILTER_ALL ||
      filters.severity !== WORKSPACE_FINDING_FILTER_ALL ||
      filters.pqc !== WORKSPACE_FINDING_FILTER_ALL ||
      filters.status !== WORKSPACE_FINDING_FILTER_ALL ||
      filters.sourceScope !== WORKSPACE_FINDING_FILTER_ALL ||
      filters.postQuantumImpact !== WORKSPACE_FINDING_FILTER_ALL,
    [filters],
  );

  return {
    filters,
    setPriority,
    setSeverity,
    setPqc,
    setStatus,
    setSourceScope,
    setPostQuantumImpact,
    reset,
    active,
  };
}

export function filterWorkspaceFindingsByColumns(
  findings: WorkspaceFindingRow[],
  filters: WorkspaceFindingColumnFilters,
): WorkspaceFindingRow[] {
  return findings.filter((f) => {
    const priority = displayPriorityForFinding(f);
    if (filters.priority !== WORKSPACE_FINDING_FILTER_ALL && priority !== filters.priority) {
      return false;
    }
    if (filters.severity !== WORKSPACE_FINDING_FILTER_ALL) {
      const bucket = displaySeverity(f.severity, f.priority);
      if (bucket !== filters.severity) return false;
    }
    if (filters.pqc !== WORKSPACE_FINDING_FILTER_ALL) {
      const key = normalizePqcLabelFromFinding(f);
      if (key !== filters.pqc) return false;
    }
    if (filters.status !== WORKSPACE_FINDING_FILTER_ALL) {
      if (normalizeFindingStatus(f.status) !== filters.status) return false;
    }
    if (filters.sourceScope !== WORKSPACE_FINDING_FILTER_ALL) {
      const scopeKey = normalizeSourceScopeKey(f.source_scope);
      if (scopeKey !== filters.sourceScope) return false;
    }
    if (filters.postQuantumImpact !== WORKSPACE_FINDING_FILTER_ALL) {
      const impactKey = normalizePostQuantumImpactKey(f.post_quantum_impact);
      if (impactKey !== filters.postQuantumImpact) return false;
    }
    return true;
  });
}

function WorkspaceFindingColumnFilter({
  label,
  value,
  onChange,
  options,
  triggerClassName,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  triggerClassName?: string;
}) {
  const displayLabel =
    value === WORKSPACE_FINDING_FILTER_ALL
      ? "All"
      : (options.find((opt) => opt.value === value)?.label ?? "—");

  return (
    <Field orientation="horizontal" className="w-auto items-center gap-2">
      <FieldLabel className="text-xs font-medium whitespace-nowrap text-muted-foreground">
        {label}
      </FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => {
          if (next == null) return;
          onChange(next);
        }}
      >
        <SelectTrigger size="sm" className={cn("min-w-[7.5rem]", triggerClassName)} aria-label={label}>
          <SelectValue>{displayLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={WORKSPACE_FINDING_FILTER_ALL}>All</SelectItem>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function WorkspaceFindingsFilterControls({
  filters,
  onPriorityChange,
  onSeverityChange,
  onPqcChange,
  onStatusChange,
  onSourceScopeChange,
  onPostQuantumImpactChange,
  onReset,
  filtersActive,
}: {
  filters: WorkspaceFindingColumnFilters;
  onPriorityChange: (value: string) => void;
  onSeverityChange: (value: string) => void;
  onPqcChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onSourceScopeChange: (value: string) => void;
  onPostQuantumImpactChange: (value: string) => void;
  onReset: () => void;
  filtersActive: boolean;
}) {
  return (
    <>
      <WorkspaceFindingColumnFilter
        label="Priority"
        value={filters.priority}
        onChange={onPriorityChange}
        options={PRIORITY_FILTER_ORDER.map((p) => ({ value: p, label: p }))}
      />
      <WorkspaceFindingColumnFilter
        label="Severity"
        value={filters.severity}
        onChange={onSeverityChange}
        options={SEVERITY_FILTER_ORDER.map((key) => ({
          value: key,
          label: severityLabel(key),
        }))}
      />
      <WorkspaceFindingColumnFilter
        label="PQC"
        value={filters.pqc}
        onChange={onPqcChange}
        options={PQC_LABEL_ORDER.map((key) => ({
          value: key,
          label: pqcLabelDisplay(key),
        }))}
      />
      <WorkspaceFindingColumnFilter
        label="Status"
        value={filters.status}
        onChange={onStatusChange}
        triggerClassName="min-w-[9.5rem]"
        options={FINDING_WORKFLOW_STATUS_OPTIONS.map((opt) => ({
          value: opt.value,
          label: opt.label,
        }))}
      />
      <WorkspaceFindingColumnFilter
        label="Source scope"
        value={filters.sourceScope}
        onChange={onSourceScopeChange}
        triggerClassName="min-w-[9.5rem]"
        options={SOURCE_SCOPE_ORDER.map((key) => ({
          value: key,
          label: SOURCE_SCOPE_LABEL[key],
        }))}
      />
      <WorkspaceFindingColumnFilter
        label="PQ impact"
        value={filters.postQuantumImpact}
        onChange={onPostQuantumImpactChange}
        triggerClassName="min-w-[9.5rem]"
        options={POST_QUANTUM_IMPACT_ORDER.map((key) => ({
          value: key,
          label: POST_QUANTUM_IMPACT_LABEL[key],
        }))}
      />
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-8 px-0 text-xs font-medium"
        disabled={!filtersActive}
        onClick={onReset}
      >
        Reset
      </Button>
    </>
  );
}