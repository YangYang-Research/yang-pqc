import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { TablePageSizeSelect, type TablePageSize } from "@/components/paginated-table-footer";

export function TableListToolbar({
  searchPlaceholder,
  query,
  onQueryChange,
  searchAriaLabel,
  pageSize,
  onPageSizeChange,
}: {
  searchPlaceholder: string;
  query: string;
  onQueryChange: (value: string) => void;
  searchAriaLabel: string;
  pageSize?: TablePageSize;
  onPageSizeChange?: (size: TablePageSize) => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:ml-auto">
        {pageSize !== undefined && onPageSizeChange ? (
          <TablePageSizeSelect pageSize={pageSize} onPageSizeChange={onPageSizeChange} />
        ) : null}
        <div className="relative w-full sm:w-auto sm:min-w-[14rem] sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAriaLabel}
            className="pl-8"
          />
        </div>
      </div>
    </div>
  );
}