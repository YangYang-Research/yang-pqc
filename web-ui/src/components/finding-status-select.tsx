import {
  FINDING_WORKFLOW_STATUS_OPTIONS,
  normalizeFindingStatus,
  type FindingWorkflowStatusValue,
} from "@/lib/finding-status";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function FindingStatusSelect({
  value,
  onValueChange,
  disabled,
}: {
  value: string;
  onValueChange: (status: FindingWorkflowStatusValue) => void;
  disabled?: boolean;
}) {
  const current = normalizeFindingStatus(value);

  return (
    <Select
      value={current}
      onValueChange={(next) => onValueChange(next as FindingWorkflowStatusValue)}
      disabled={disabled}
    >
      <SelectTrigger
        size="sm"
        className="w-fit"
        aria-label="Finding status"
        onClick={(event) => event.stopPropagation()}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FINDING_WORKFLOW_STATUS_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}