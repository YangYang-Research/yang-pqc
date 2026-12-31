import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { PasswordInput } from "@/components/password-input";
import { PASSWORD_POLICY_HINT, validateNewPassword } from "@/lib/password-policy";
import type { WorkspaceRole } from "@/lib/workspace-role";

export type AuthProfile = {
  username: string;
  must_change_password: boolean;
  role: WorkspaceRole;
};

export function ChangePasswordDialog({
  open,
  onOpenChange,
  forced,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** First-login flow: no current password; dialog cannot be dismissed until success. */
  forced?: boolean;
  onSuccess: (profile: AuthProfile) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
  }, [open]);

  async function submit() {
    const policyError = validateNewPassword(newPassword);
    if (policyError) {
      toast.error(policyError);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    setPending(true);
    try {
      const profile = await api<AuthProfile>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: forced ? undefined : currentPassword,
          newPassword,
        }),
      });
      toast.success("Password updated");
      onSuccess(profile);
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (forced && !next) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={!forced}
        onEscapeKeyDown={forced ? (e) => e.preventDefault() : undefined}
        onPointerDownOutside={forced ? (e) => e.preventDefault() : undefined}
        className="sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{forced ? "Set a new password" : "Change password"}</DialogTitle>
          <DialogDescription>
            {forced
              ? "The default password must be changed before you can use the workspace."
              : "Update the password for your local workspace account."}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          {!forced ? (
            <Field>
              <FieldLabel htmlFor="current-password">Current password</FieldLabel>
              <PasswordInput
                id="current-password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </Field>
          ) : null}
          <Field>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
          </Field>
          <Field>
            <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
            <PasswordInput
              id="confirm-password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          {!forced ? (
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          ) : null}
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            Save password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}