import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";

export function filterOptionsForMulti(
  options: { value: string; label: string }[],
): { value: string; label: string }[] {
  return options.filter((o) => o.value !== "all");
}

export function FilterMultiSelect({
  label,
  options,
  selected,
  onSelectedChange,
  className,
}: {
  label: string;
  options: { value: string; label: string }[];
  selected: ReadonlySet<string>;
  onSelectedChange: (next: Set<string>) => void;
  className?: string;
}) {
  if (options.length === 0) return null;

  const toggle = (value: string) => {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onSelectedChange(next);
  };

  const summary =
    selected.size === 0
      ? "All"
      : selected.size === 1
        ? (options.find((o) => selected.has(o.value))?.label ?? "1")
        : `${selected.size}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(
            "h-8 max-w-[11rem] justify-between gap-1.5 px-2.5 font-normal",
            selected.size > 0 && "border-primary/40 bg-primary/5",
            className,
          )}
          aria-label={`${label} filter`}
        >
          <span className="min-w-0 truncate text-left text-xs">
            <span className="text-muted-foreground">{label}</span>
            <span className="mx-1 text-muted-foreground">·</span>
            <span className="font-medium text-foreground">{summary}</span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 min-w-[10rem] overflow-y-auto">
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={selected.has(option.value)}
            onCheckedChange={() => toggle(option.value)}
            onSelect={(event) => event.preventDefault()}
          >
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}