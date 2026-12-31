import { pqcLabelBadgeClass, pqcLabelDisplay } from "@/lib/pqc-label";

export function PqcLabelBadge({ value }: { value: string }) {
  return (
    <span className={pqcLabelBadgeClass(value)} title={pqcLabelDisplay(value)}>
      {pqcLabelDisplay(value)}
    </span>
  );
}