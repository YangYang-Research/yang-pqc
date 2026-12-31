import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { ImportVerifyStep } from "@/lib/import-verify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "cn";

function StepIcon({ status }: { status: ImportVerifyStep["status"] }) {
  if (status === "pass") {
    return <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />;
  }
  if (status === "warn") {
    return <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden />;
  }
  return <XCircle className="size-4 shrink-0 text-destructive" aria-hidden />;
}

export function ImportVerifyDialog({
  open,
  onOpenChange,
  loading,
  steps,
  canImport,
  duplicateReportId,
  pendingImport,
  onConfirm,
  onOpenDuplicateScan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading: boolean;
  steps: ImportVerifyStep[] | null;
  canImport: boolean;
  duplicateReportId?: string | null;
  pendingImport: boolean;
  onConfirm: () => void;
  onOpenDuplicateScan?: () => void;
}) {
  const hasWarn = steps?.some((s) => s.status === "warn") ?? false;
  const isDuplicate = Boolean(duplicateReportId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent stacked className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Verify import</DialogTitle>
          <DialogDescription>
            Checks must pass before import. Warnings can be acknowledged.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-[8rem]">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Running checks…
            </div>
          ) : steps && steps.length > 0 ? (
            <ol className="flex flex-col gap-3">
              {steps.map((step) => (
                <li key={step.id} className="flex gap-2 text-sm">
                  <StepIcon status={step.status} />
                  <div className="min-w-0">
                    <div
                      className={cn(
                        "font-medium",
                        step.status === "fail" && "text-destructive",
                      )}
                    >
                      {step.label}
                    </div>
                    <p className="text-muted-foreground text-xs leading-snug">{step.message}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No checks yet.</p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {isDuplicate ? (
            <Button type="button" onClick={onOpenDuplicateScan}>
              Open scan
            </Button>
          ) : (
            <Button
              type="button"
              disabled={loading || !canImport || pendingImport}
              onClick={onConfirm}
            >
              {pendingImport
                ? "Importing…"
                : hasWarn
                  ? "Import anyway"
                  : "Confirm import"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}