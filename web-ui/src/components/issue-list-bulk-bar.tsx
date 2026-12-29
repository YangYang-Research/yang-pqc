import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FindingStatusSelect } from "@/components/finding-status-select";
import type { FindingWorkflowStatusValue } from "@/lib/finding-status";
import type { IssueListBulkAction } from "@/lib/issue-bulk-action";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type BulkKind = IssueListBulkAction["kind"] | null;

export function IssueListBulkBar({
  selectedCount,
  allVisibleSelected,
  visibleCount,
  selectedIds,
  onSelectAllVisible,
  onClear,
  onBulkAction,
  disabled,
}: {
  selectedCount: number;
  allVisibleSelected: boolean;
  visibleCount: number;
  selectedIds: string[];
  onSelectAllVisible: () => void;
  onClear: () => void;
  onBulkAction?: (findingIds: string[], action: IssueListBulkAction) => void | Promise<void>;
  disabled?: boolean;
}) {
  const [bulkKind, setBulkKind] = useState<BulkKind>(null);
  const [status, setStatus] = useState<FindingWorkflowStatusValue>("open");
  const [expiresAt, setExpiresAt] = useState("");
  const [comment, setComment] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [applying, setApplying] = useState(false);

  const formDialogOpen = bulkKind === "status" || bulkKind === "comment";
  const showExpiration = bulkKind === "status" && status === "accepted_risk";

  const resetBulkForm = () => {
    setBulkKind(null);
    setExpiresAt("");
    setComment("");
    setDeleteOpen(false);
  };

  const runAction = async (action: IssueListBulkAction) => {
    if (!onBulkAction || selectedIds.length === 0) return;
    setApplying(true);
    try {
      await onBulkAction(selectedIds, action);
      resetBulkForm();
      onClear();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setApplying(false);
    }
  };

  const applyStatus = () => {
    void runAction({
      kind: "status",
      status,
      accepted_risk_expires_at:
        status === "accepted_risk" ? expiresAt.trim() || null : null,
    });
  };

  const applyComment = () => {
    const text = comment.trim();
    if (!text) {
      toast.error("Enter a comment.");
      return;
    }
    void runAction({ kind: "comment", workflow_note: text });
  };

  const confirmDelete = () => {
    void runAction({ kind: "delete" });
  };

  return (
    <>
      <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground tabular-nums">
            {selectedCount} selected
          </span>
          {selectedCount > 0 ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-0"
              disabled={allVisibleSelected}
              onClick={onSelectAllVisible}
            >
              Select all ({visibleCount})
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" disabled={disabled || applying}>
                Bulk Action
                <ChevronDown data-icon="inline-end" className="size-4 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem
                onSelect={() => {
                  setStatus("open");
                  setBulkKind("status");
                }}
              >
                Status
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  setComment("");
                  setBulkKind("comment");
                }}
              >
                Comment
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  setBulkKind("delete");
                  setDeleteOpen(true);
                }}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            Clear
          </Button>
        </div>
      </div>

      <Dialog
        open={formDialogOpen}
        onOpenChange={(open) => {
          if (!open) resetBulkForm();
        }}
      >
        <DialogContent className="sm:max-w-md">
          {bulkKind === "status" ? (
            <>
              <DialogHeader>
                <DialogTitle>Bulk status</DialogTitle>
                <DialogDescription>
                  Update workflow status for {selectedCount} selected finding(s).
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-4 py-2">
                <div className="space-y-2">
                  <Label>Status</Label>
                  <FindingStatusSelect
                    value={status}
                    disabled={disabled || applying}
                    onValueChange={(value) => {
                      setStatus(value);
                      if (value !== "accepted_risk") setExpiresAt("");
                    }}
                  />
                </div>
                {showExpiration ? (
                  <div className="space-y-2">
                    <Label htmlFor="bulk-expiration">Expiration</Label>
                    <Input
                      id="bulk-expiration"
                      type="date"
                      value={expiresAt}
                      disabled={disabled || applying}
                      className="w-full max-w-[11rem] bg-white"
                      onChange={(event) => setExpiresAt(event.target.value)}
                    />
                  </div>
                ) : null}
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  disabled={applying}
                  onClick={resetBulkForm}
                >
                  Cancel
                </Button>
                <Button type="button" disabled={disabled || applying} onClick={applyStatus}>
                  Apply
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {bulkKind === "comment" ? (
            <>
              <DialogHeader>
                <DialogTitle>Bulk comment</DialogTitle>
                <DialogDescription>
                  Add a comment to {selectedCount} selected finding(s).
                </DialogDescription>
              </DialogHeader>
              <div className="py-2">
                <div className="space-y-2">
                  <Label htmlFor="bulk-comment">Comment</Label>
                  <Textarea
                    id="bulk-comment"
                    value={comment}
                    disabled={disabled || applying}
                    placeholder="Add comment to selected findings…"
                    className="min-h-24 bg-white"
                    onChange={(event) => setComment(event.target.value)}
                  />
                </div>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  disabled={applying}
                  onClick={resetBulkForm}
                >
                  Cancel
                </Button>
                <Button type="button" disabled={disabled || applying} onClick={applyComment}>
                  Apply
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open && bulkKind === "delete") setBulkKind(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selectedCount} finding(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the selected findings from this scan. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={applying} onClick={confirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}