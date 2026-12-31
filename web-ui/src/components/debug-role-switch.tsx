import {
  WORKSPACE_ROLE_LABEL,
  WORKSPACE_ROLES,
  type WorkspaceRole,
} from "@/lib/workspace-role";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function DebugRoleSwitch({
  role,
  onRole,
}: {
  role: WorkspaceRole;
  onRole: (role: WorkspaceRole) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs text-muted-foreground sm:inline">Debug role</span>
      <Select value={role} onValueChange={(v) => onRole(v as WorkspaceRole)}>
        <SelectTrigger size="sm" className="w-[8.5rem]" aria-label="Debug role">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {WORKSPACE_ROLES.map((r) => (
            <SelectItem key={r} value={r}>
              {WORKSPACE_ROLE_LABEL[r]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}