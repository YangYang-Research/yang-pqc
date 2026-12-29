import { useState } from "react";
import { toast } from "sonner";
import { api, type ApiKeyRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format-datetime";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ApiKeysPanel({
  projectId,
  projectName,
  keys,
  onChange,
}: {
  projectId: string;
  projectName: string;
  keys: ApiKeyRow[];
  onChange: () => Promise<void>;
}) {
  const [name, setName] = useState("CI import");
  const [token, setToken] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Create API key</CardTitle>
          <CardDescription>
            Scoped project: <span className="font-medium">{projectName}</span>. POST{" "}
            <code className="text-xs">/api/v1/import</code> with Bearer token, fields{" "}
            <code className="text-xs">projectId</code> and <code className="text-xs">file</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="max-w-md">
            <Field>
              <FieldLabel htmlFor="key-name">Key name</FieldLabel>
              <Input
                id="key-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Button
              onClick={() =>
                api<{ token: string }>("/api/api-keys", {
                  method: "POST",
                  body: JSON.stringify({ name, projectId }),
                }).then((d) => {
                  setToken(d.token);
                  toast.success("API key created");
                  onChange();
                })
              }
            >
              Create key
            </Button>
          </FieldGroup>
        </CardContent>
      </Card>

      {token ? (
        <Alert>
          <AlertTitle>Copy this token now</AlertTitle>
          <AlertDescription>
            <code className="mt-2 block break-all font-mono text-xs">{token}</code>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Active keys</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Prefix</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => (
                <TableRow key={k.id}>
                  <TableCell className="font-medium">{k.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {k.project_name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{k.key_prefix}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground" title={k.created_at}>
                    {formatDateTime(k.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() =>
                        api(`/api/api-keys/${k.id}`, { method: "DELETE" }).then(() => {
                          toast.success("Key revoked");
                          onChange();
                        })
                      }
                    >
                      Revoke
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {keys.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">
                    No API keys yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}