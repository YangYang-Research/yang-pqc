import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

/** First two pages, optional current (when in the middle), last page. */
function pageNumberSlots(current: number, total: number): number[] {
  if (total <= 3) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const slots = new Set<number>([1, 2, total]);
  if (current > 2 && current < total) {
    slots.add(current);
  }
  return [...slots].sort((a, b) => a - b);
}
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const TABLE_PAGE_SIZES = [10, 20, 50, 100] as const;
export type TablePageSize = (typeof TABLE_PAGE_SIZES)[number];

export function TablePageSizeSelect({
  pageSize,
  onPageSizeChange,
}: {
  pageSize: TablePageSize;
  onPageSizeChange: (size: TablePageSize) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="text-sm whitespace-nowrap text-muted-foreground">Rows</span>
      <Select
        value={String(pageSize)}
        onValueChange={(value) => onPageSizeChange(Number(value) as TablePageSize)}
      >
        <SelectTrigger className="w-[5.5rem]" size="sm" aria-label="Rows per page">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {TABLE_PAGE_SIZES.map((size) => (
            <SelectItem key={size} value={String(size)}>
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PaginatedTableFooter({
  rangeStart,
  rangeEnd,
  total,
  page,
  pageCount,
  onPageChange,
}: {
  rangeStart: number;
  rangeEnd: number;
  total: number;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}) {
  if (total <= 0) return null;

  const numbers = pageNumberSlots(page, pageCount);
  let prevNumber = 0;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        Showing {rangeStart}–{rangeEnd} of {total}
      </p>
      <Pagination className="mx-0 w-auto justify-end">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              href="#"
              className={page <= 1 ? "pointer-events-none opacity-50" : undefined}
              onClick={(e) => {
                e.preventDefault();
                if (page > 1) onPageChange(page - 1);
              }}
            />
          </PaginationItem>
          {numbers.flatMap((pageNumber) => {
            const nodes = [];
            if (pageNumber - prevNumber > 1) {
              nodes.push(
                <PaginationItem key={`ellipsis-${pageNumber}`}>
                  <PaginationEllipsis />
                </PaginationItem>,
              );
            }
            prevNumber = pageNumber;
            nodes.push(
              <PaginationItem key={pageNumber}>
                <PaginationLink
                  href="#"
                  isActive={pageNumber === page}
                  onClick={(e) => {
                    e.preventDefault();
                    if (pageNumber !== page) onPageChange(pageNumber);
                  }}
                >
                  {pageNumber}
                </PaginationLink>
              </PaginationItem>,
            );
            return nodes;
          })}
          <PaginationItem>
            <PaginationNext
              href="#"
              className={page >= pageCount ? "pointer-events-none opacity-50" : undefined}
              onClick={(e) => {
                e.preventDefault();
                if (page < pageCount) onPageChange(page + 1);
              }}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}