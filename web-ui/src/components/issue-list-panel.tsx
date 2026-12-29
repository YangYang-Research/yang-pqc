import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FindingStatusSelect } from "@/components/finding-status-select";
import { FindingToneBadge } from "@/components/finding-tone-badge";
import {
  PaginatedTableFooter,
  TablePageSizeSelect,
  type TablePageSize,
} from "@/components/paginated-table-footer";
import { IssueListBulkBar } from "@/components/issue-list-bulk-bar";
import type { FindingWorkflowStatusValue } from "@/lib/finding-status";
import type { IssueListBulkAction } from "@/lib/issue-bulk-action";
import { Button } from "@/components/ui/button";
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
  location: string;
  algorithm: string;
  violation: string;
  recommend: string;
  status: string;
};

export function IssueListPanel({
  title,
  items,
  searchPlaceholder = "Search…",
  filterOptions,
  severityFilterOptions,
  className,
  onStatusChange,
  statusChangeDisabled,
  onBulkAction,
  activeFindingId,
  onFindingClick,
}: {
  title: string;
  items: IssueListPanelItem[];
  searchPlaceholder?: string;
  filterOptions?: { value: string; label: string }[];
  severityFilterOptions?: { value: string; label: string }[];
  className?: string;
  onStatusChange?: (findingId: string, status: FindingWorkflowStatusValue) => void | Promise<void>;
  statusChangeDisabled?: boolean;
  onBulkAction?: (findingIds: string[], action: IssueListBulkAction) => void | Promise<void>;
  activeFindingId?: string | null;
  onFindingClick?: (findingId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [pageSize, setPageSize] = useState<TablePageSize>(DEFAULT_PAGE_SIZE);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return items.filter((item) => {
      if (priorityFilter !== "all" && item.priority !== priorityFilter) return false;
      if (
        severityFilter !== "all" &&
        item.severity.toLowerCase() !== severityFilter.toLowerCase()
      ) {
        return false;
      }
      if (!normalized) return true;
      return [
        item.priority,
        item.severity,
        item.location,
        item.algorithm,
        item.violation,
        item.recommend,
        item.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [items, query, priorityFilter, severityFilter]);

  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const rangeStart = visible.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, visible.length);
  const pageItems = visible.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [query, priorityFilter, severityFilter, items, pageSize]);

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

  const priorityChips = filterOptions ?? [{ value: "all", label: "All" }];
  const severityChips = severityFilterOptions ?? [{ value: "all", label: "All" }];
  const showFilterBar = priorityChips.length > 1 || severityChips.length > 1;

  function FilterChipRow({
    label,
    options,
    active,
    onSelect,
  }: {
    label: string;
    options: { value: string; label: string }[];
    active: string;
    onSelect: (value: string) => void;
  }) {
    if (options.length <= 1) return null;
    return (
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
        <span className="shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
        {options.map((option) => (
          <Button
            key={`${label}-${option.value}`}
            size="sm"
            variant={active === option.value ? "default" : "outline"}
            className="h-7 shrink-0"
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    );
  }

  return (
    <section
      className={cn(
        "flex min-h-[20rem] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card ring-1 ring-foreground/10",
        className,
      )}
    >
      <header className="flex h-14 items-center gap-3 border-b px-4">
        <h2 className="truncate text-sm font-medium">{title}</h2>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
          {visible.length}
        </span>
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
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2">
          <FilterChipRow
            label="Priority"
            options={priorityChips}
            active={priorityFilter}
            onSelect={setPriorityFilter}
          />
          <FilterChipRow
            label="Severity"
            options={severityChips}
            active={severityFilter}
            onSelect={setSeverityFilter}
          />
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
              <TableHead className="min-w-[10rem]">Violation</TableHead>
              <TableHead className="w-24">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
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
                    <FindingToneBadge kind="severity" value={item.severity} />
                  </TableCell>
                  <TableCell className="max-w-[14rem] truncate" title={item.location}>
                    {item.location}
                  </TableCell>
                  <TableCell className="max-w-[12rem] truncate" title={item.algorithm}>
                    {item.algorithm}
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