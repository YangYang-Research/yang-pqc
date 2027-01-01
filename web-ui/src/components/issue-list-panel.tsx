import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FindingStatusSelect } from "@/components/finding-status-select";
import { FindingToneBadge } from "@/components/finding-tone-badge";
import { PqcLabelBadge } from "@/components/pqc-label-badge";
import { findingToneBadgeClass, findingToneBadgeStyle } from "@/lib/finding-tone";
import { displaySeverity } from "@/lib/severity";
import {
  PaginatedTableFooter,
  TablePageSizeSelect,
  type TablePageSize,
} from "@/components/paginated-table-footer";
import { IssueListBulkBar } from "@/components/issue-list-bulk-bar";
import {
  FilterMultiSelect,
  filterOptionsForMulti,
} from "@/components/filter-multi-select";
import {
  normalizeFindingStatus,
  type FindingWorkflowStatusValue,
} from "@/lib/finding-status";
import type { IssueListBulkAction } from "@/lib/issue-bulk-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  POST_QUANTUM_IMPACT_LABEL,
  SOURCE_SCOPE_LABEL,
} from "@/lib/dimension-display";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "cn";

const DEFAULT_PAGE_SIZE: TablePageSize = 10;

export type IssueListPanelItem = {
  id: string;
  priority: string;
  severity: string;
  pqcLabel: string;
  location: string;
  algorithm: string;
  violation: string;
  recommend: string;
  status: string;
  sourceScopeKey: string;
  postQuantumImpactKey: string;
};

export function IssueListPanel({
  title = "Findings",
  items,
  searchPlaceholder = "Search…",
  filterOptions,
  severityFilterOptions,
  pqcFilterOptions,
  statusFilterOptions,
  sourceScopeFilterOptions,
  postQuantumImpactFilterOptions,
  className,
  onStatusChange,
  statusChangeDisabled,
  onBulkAction,
  activeFindingId,
  onFindingClick,
  showSeveritySummary = true,
}: {
  title?: string;
  items: IssueListPanelItem[];
  showSeveritySummary?: boolean;
  searchPlaceholder?: string;
  filterOptions?: { value: string; label: string }[];
  severityFilterOptions?: { value: string; label: string }[];
  pqcFilterOptions?: { value: string; label: string }[];
  statusFilterOptions?: { value: string; label: string }[];
  sourceScopeFilterOptions?: { value: string; label: string }[];
  postQuantumImpactFilterOptions?: { value: string; label: string }[];
  className?: string;
  onStatusChange?: (findingId: string, status: FindingWorkflowStatusValue) => void | Promise<void>;
  statusChangeDisabled?: boolean;
  onBulkAction?: (findingIds: string[], action: IssueListBulkAction) => void | Promise<void>;
  activeFindingId?: string | null;
  onFindingClick?: (findingId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<Set<string>>(() => new Set());
  const [severityFilter, setSeverityFilter] = useState<Set<string>>(() => new Set());
  const [pqcFilter, setPqcFilter] = useState<Set<string>>(() => new Set());
  const [statusFilter, setStatusFilter] = useState<Set<string>>(() => new Set());
  const [sourceScopeFilter, setSourceScopeFilter] = useState<Set<string>>(() => new Set());
  const [postQuantumImpactFilter, setPostQuantumImpactFilter] = useState<Set<string>>(
    () => new Set(),
  );
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [pageSize, setPageSize] = useState<TablePageSize>(DEFAULT_PAGE_SIZE);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return items.filter((item) => {
      if (priorityFilter.size > 0 && !priorityFilter.has(item.priority)) return false;
      if (
        severityFilter.size > 0 &&
        !severityFilter.has(
          displaySeverity(item.severity, item.priority),
        )
      ) {
        return false;
      }
      if (
        pqcFilter.size > 0 &&
        !pqcFilter.has(item.pqcLabel.trim().toLowerCase())
      ) {
        return false;
      }
      if (
        statusFilter.size > 0 &&
        !statusFilter.has(normalizeFindingStatus(item.status))
      ) {
        return false;
      }
      if (
        sourceScopeFilter.size > 0 &&
        (!item.sourceScopeKey || !sourceScopeFilter.has(item.sourceScopeKey))
      ) {
        return false;
      }
      if (
        postQuantumImpactFilter.size > 0 &&
        (!item.postQuantumImpactKey || !postQuantumImpactFilter.has(item.postQuantumImpactKey))
      ) {
        return false;
      }
      if (!normalized) return true;
      return [
        item.priority,
        item.severity,
        item.pqcLabel,
        item.location,
        item.algorithm,
        item.violation,
        item.recommend,
        item.status,
        item.sourceScopeKey
          ? SOURCE_SCOPE_LABEL[item.sourceScopeKey as keyof typeof SOURCE_SCOPE_LABEL]
          : "",
        item.postQuantumImpactKey
          ? POST_QUANTUM_IMPACT_LABEL[
              item.postQuantumImpactKey as keyof typeof POST_QUANTUM_IMPACT_LABEL
            ]
          : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [
    items,
    query,
    priorityFilter,
    severityFilter,
    pqcFilter,
    statusFilter,
    sourceScopeFilter,
    postQuantumImpactFilter,
  ]);

  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const rangeStart = visible.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, visible.length);
  const pageItems = visible.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [
    query,
    priorityFilter,
    severityFilter,
    pqcFilter,
    statusFilter,
    sourceScopeFilter,
    postQuantumImpactFilter,
    items,
    pageSize,
  ]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const pageIds = useMemo(() => pageItems.map((item) => item.id), [pageItems]);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const somePageSelected = pageIds.some((id) => selected.has(id));

  const togglePageSelection = (checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const toggleRowSelection = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const visibleIds = useMemo(() => visible.map((item) => item.id), [visible]);
  const selectedCount = selected.size;
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  const selectAllVisible = () => {
    setSelected(new Set(visibleIds));
  };

  const clearSelection = () => {
    setSelected(new Set());
  };

  const severityCounts = useMemo(() => {
    const order = ["critical", "high", "medium", "low", "note", "info"];
    const counts = new Map<string, number>();
    for (const item of items) {
      const key = displaySeverity(item.severity, item.priority);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const ranked = order.filter((s) => counts.has(s));
    for (const key of counts.keys()) {
      if (!ranked.includes(key)) ranked.push(key);
    }
    return ranked.map((severity) => ({ severity, count: counts.get(severity)! }));
  }, [items]);

  const priorityOptions = filterOptionsForMulti(filterOptions ?? []);
  const severityOptions = filterOptionsForMulti(severityFilterOptions ?? []);
  const pqcOptions = filterOptionsForMulti(pqcFilterOptions ?? []);
  const statusOptions = filterOptionsForMulti(statusFilterOptions ?? []);
  const sourceScopeOptions = filterOptionsForMulti(sourceScopeFilterOptions ?? []);
  const postQuantumImpactOptions = filterOptionsForMulti(postQuantumImpactFilterOptions ?? []);
  const showFilterBar =
    priorityOptions.length > 0 ||
    severityOptions.length > 0 ||
    pqcOptions.length > 0 ||
    statusOptions.length > 0 ||
    sourceScopeOptions.length > 0 ||
    postQuantumImpactOptions.length > 0;

  const filtersAtDefault =
    priorityFilter.size === 0 &&
    severityFilter.size === 0 &&
    pqcFilter.size === 0 &&
    statusFilter.size === 0 &&
    sourceScopeFilter.size === 0 &&
    postQuantumImpactFilter.size === 0;

  const resetFilters = () => {
    setPriorityFilter(new Set());
    setSeverityFilter(new Set());
    setPqcFilter(new Set());
    setStatusFilter(new Set());
    setSourceScopeFilter(new Set());
    setPostQuantumImpactFilter(new Set());
  };

  return (
    <section
      className={cn(
        "flex min-h-[20rem] min-w-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      {showSeveritySummary && severityCounts.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
          {severityCounts.map(({ severity, count }) => {
            const label =
              severity === "—"
                ? "—"
                : severity.charAt(0).toUpperCase() + severity.slice(1);
            return (
              <span
                key={severity}
                className={findingToneBadgeClass("severity", severity)}
                style={findingToneBadgeStyle("severity", severity)}
                title={`${count} ${label}`}
              >
                {label}
                <span className="ml-1 tabular-nums">{count}</span>
              </span>
            );
          })}
        </div>
      ) : null}
      <header className="flex h-14 items-center gap-3 border-b px-4">
        <h2 className="truncate text-sm font-medium">{title}</h2>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <TablePageSizeSelect pageSize={pageSize} onPageSizeChange={setPageSize} />
          <div className="relative w-40 sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 pl-8"
              aria-label={searchPlaceholder}
            />
          </div>
        </div>
      </header>
      {showFilterBar ? (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 border-b px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <FilterMultiSelect
              label="Priority"
              options={priorityOptions}
              selected={priorityFilter}
              onSelectedChange={setPriorityFilter}
            />
            <FilterMultiSelect
              label="Severity"
              options={severityOptions}
              selected={severityFilter}
              onSelectedChange={setSeverityFilter}
            />
            <FilterMultiSelect
              label="PQC"
              options={pqcOptions}
              selected={pqcFilter}
              onSelectedChange={setPqcFilter}
            />
            <FilterMultiSelect
              label="Status"
              options={statusOptions}
              selected={statusFilter}
              onSelectedChange={setStatusFilter}
            />
            <FilterMultiSelect
              label="Source scope"
              options={sourceScopeOptions}
              selected={sourceScopeFilter}
              onSelectedChange={setSourceScopeFilter}
            />
            <FilterMultiSelect
              label="PQ impact"
              options={postQuantumImpactOptions}
              selected={postQuantumImpactFilter}
              onSelectedChange={setPostQuantumImpactFilter}
            />
          </div>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-8 shrink-0 px-0 text-xs font-medium"
            disabled={filtersAtDefault}
            onClick={resetFilters}
          >
            Reset
          </Button>
        </div>
      ) : null}
      {selectedCount > 0 ? (
        <IssueListBulkBar
          selectedCount={selectedCount}
          allVisibleSelected={allVisibleSelected}
          visibleCount={visible.length}
          selectedIds={[...selected]}
          onSelectAllVisible={selectAllVisible}
          onClear={clearSelection}
          onBulkAction={onBulkAction}
          disabled={statusChangeDisabled}
        />
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-9 max-w-9 px-0 py-3 pl-4 pr-2">
                <Checkbox
                  checked={
                    allPageSelected ? true : somePageSelected ? "indeterminate" : false
                  }
                  onCheckedChange={(value) => togglePageSelection(value === true)}
                  aria-label="Select all on this page"
                />
              </TableHead>
              <TableHead className="w-16">Priority</TableHead>
              <TableHead className="w-24">Severity</TableHead>
              <TableHead className="min-w-[10rem]">Location</TableHead>
              <TableHead className="min-w-[8rem]">Algorithm</TableHead>
              <TableHead className="w-[6.5rem]">PQC</TableHead>
              <TableHead className="min-w-[7rem]">Source scope</TableHead>
              <TableHead className="min-w-[10rem]">Violation</TableHead>
              <TableHead className="w-24">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="h-24 text-center text-muted-foreground">
                  No items.
                </TableCell>
              </TableRow>
            ) : (
              pageItems.map((item) => (
                <TableRow
                  key={item.id}
                  data-state={selected.has(item.id) ? "selected" : undefined}
                  className={cn(
                    onFindingClick && "cursor-pointer",
                    activeFindingId === item.id && "bg-muted/70",
                  )}
                  onClick={() => onFindingClick?.(item.id)}
                >
                  <TableCell className="w-9 max-w-9 px-0 py-3 pl-4 pr-2">
                    <Checkbox
                      checked={selected.has(item.id)}
                      onCheckedChange={(value) =>
                        toggleRowSelection(item.id, value === true)
                      }
                      aria-label="Select finding"
                      onClick={(event) => event.stopPropagation()}
                    />
                  </TableCell>
                  <TableCell>
                    <FindingToneBadge kind="priority" value={item.priority} />
                  </TableCell>
                  <TableCell>
                    <FindingToneBadge
                      kind="severity"
                      value={item.severity}
                      priority={item.priority}
                    />
                  </TableCell>
                  <TableCell className="max-w-[14rem] truncate" title={item.location}>
                    {item.location}
                  </TableCell>
                  <TableCell className="max-w-[12rem] truncate" title={item.algorithm}>
                    {item.algorithm}
                  </TableCell>
                  <TableCell>
                    <PqcLabelBadge value={item.pqcLabel} />
                  </TableCell>
                  <TableCell>
                    {item.sourceScopeKey ? (
                      <Badge variant="outline" className="text-xs font-normal">
                        {
                          SOURCE_SCOPE_LABEL[
                            item.sourceScopeKey as keyof typeof SOURCE_SCOPE_LABEL
                          ]
                        }
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[14rem] truncate" title={item.violation}>
                    {item.violation}
                  </TableCell>
                  <TableCell className="min-w-[10rem]" onClick={(e) => e.stopPropagation()}>
                    {onStatusChange ? (
                      <FindingStatusSelect
                        value={item.status}
                        disabled={statusChangeDisabled}
                        onValueChange={(status) => onStatusChange(item.id, status)}
                      />
                    ) : (
                      <span className="text-muted-foreground">{item.status}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {visible.length > 0 ? (
        <footer className="border-t px-4 py-3">
          <PaginatedTableFooter
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            total={visible.length}
            page={safePage}
            pageCount={pageCount}
            onPageChange={setPage}
          />
        </footer>
      ) : null}
    </section>
  );
}