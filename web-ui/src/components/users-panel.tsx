import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format-datetime";
import { PasswordInput } from "@/components/password-input";
import { USERNAME_POLICY_HINT, validateUsername } from "@/lib/username-policy";
import {
  WORKSPACE_ROLE_LABEL,
  WORKSPACE_ROLES,
  type WorkspaceRole,
} from "@/lib/workspace-role";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type WorkspaceUserRow = {
  id: string;
  username: string;
  role: WorkspaceRole;
  must_change_password: boolean;
  created_at: string;
};

export function UsersPanel() {
  const [users, setUsers] = useState<WorkspaceUserRow[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("maintainer");
  const [roleDraft, setRoleDraft] = useState<Record<string, WorkspaceRole>>({});

  const refresh = useCallback(async () => {
    const data = await api<{ users: WorkspaceUserRow[] }>("/api/users");
    setUsers(data.users);
    setRoleDraft(
      Object.fromEntries(data.users.map((u) => [u.id, u.role])) as Record<string, WorkspaceRole>,
    );
  }, []);

  useEffect(() => {
    refresh().catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  }, [refresh]);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          <CardDescription>
            Workspace accounts and roles. Only admins can manage users and API keys.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="max-w-md gap-4">
            <Field>
              <FieldLabel htmlFor="new-username">Username</FieldLabel>
              <Input
                id="new-username"
                value={username}
                minLength={5}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">{USERNAME_POLICY_HINT}</p>
            </Field>
            <Field>
              <FieldLabel htmlFor="new-password">Password</FieldLabel>
              <PasswordInput
                id="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
              <p className="text-xs text-muted-foreground">
                Temporary password. User must set a new password on first login.
              </p>
            </Field>
            <Field>
              <FieldLabel>Role</FieldLabel>
              <Select value={role} onValueChange={(v) => setRole(v as WorkspaceRole)}>
                <SelectTrigger>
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
            </Field>
            <Button
              type="button"
              onClick={() => {
                const usernameError = validateUsername(username);
                if (usernameError) {
                  toast.error(usernameError);
                  return;
                }
                if (!password) {
                  toast.error("Password is required");
                  return;
                }
                api("/api/users", {
                  method: "POST",
                  body: JSON.stringify({ username: username.trim(), password, role }),
                })
                  .then(() => {
                    toast.success("User created");
                    setUsername("");
                    setPassword("");
                    return refresh();
                  })
                  .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
              }}
            >
              Create user
            </Button>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>All users</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Username</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.username}</TableCell>
                  <TableCell>
                    <Select
                      value={roleDraft[u.id] ?? u.role}
                      onValueChange={(v) =>
                        setRoleDraft((prev) => ({ ...prev, [u.id]: v as WorkspaceRole }))
                      }
                    >
                      <SelectTrigger className="w-[10rem]">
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
                  </TableCell>
                  <TableCell className="text-muted-foreground" title={u.created_at}>
                    {formatDateTime(u.created_at)}
                    {u.must_change_password ? (
                      <span className="ml-2 text-xs text-amber-600 dark:text-amber-500">
                        must change password
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={(roleDraft[u.id] ?? u.role) === u.role}
                      onClick={() => {
                        const next = roleDraft[u.id] ?? u.role;
                        api(`/api/users/${encodeURIComponent(u.id)}`, {
                          method: "PATCH",
                          body: JSON.stringify({ role: next }),
                        })
                          .then(() => {
                            toast.success("Role updated");
                            return refresh();
                          })
                          .catch((e) =>
                            toast.error(e instanceof Error ? e.message : String(e)),
                          );
                      }}
                    >
                      Save role
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}