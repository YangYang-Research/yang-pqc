import { Copy } from "lucide-react";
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

const CURL_NEW_SCAN = `curl -sS -X POST "http://127.0.0.1:9000/api/v1/import" \\
  -H "Authorization: Bearer ypqc_…" \\
  -F "projectId=<project-uuid>" \\
  -F "file=@path/to/ypqc-cbom.json;type=application/json"`;

const CURL_NEW_VERSION = `curl -sS -X POST "http://127.0.0.1:9000/api/v1/import" \\
  -H "Authorization: Bearer ypqc_…" \\
  -F "projectId=<project-uuid>" \\
  -F "newVersionOfScan=<existing-scan-uuid>" \\
  -F "file=@path/to/ypqc-cbom-v2.json;type=application/json"`;

function GuideCurlExample({ command }: { command: string }) {
  return (
    <div className="overflow-hidden rounded-md border bg-muted/40">
      <div className="flex items-center justify-end border-b border-border/60 bg-muted/60 px-2 py-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 px-2 text-xs"
          onClick={() => {
            void navigator.clipboard.writeText(command).then(
              () => toast.success("curl copied"),
              () => toast.error("Could not copy"),
            );
          }}
        >
          <Copy className="size-3.5" aria-hidden />
          Copy
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs text-foreground">{command}</pre>
    </div>
  );
}

export function ApiKeysPanel({
  keys,
  onChange,
}: {
  keys: ApiKeyRow[];
  onChange: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [token, setToken] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Create API key</CardTitle>
          <CardDescription>
            Keys work across the workspace (not tied to one project or scan). POST{" "}
            <code className="text-xs">/api/v1/import</code> with Bearer token; send{" "}
            <code className="text-xs">projectId</code> and <code className="text-xs">file</code> on
            each import.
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
                  body: JSON.stringify({ name }),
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
                <TableHead>Prefix</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => (
                <TableRow key={k.id}>
                  <TableCell className="font-medium">{k.name}</TableCell>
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
                  <TableCell colSpan={4} className="h-16 text-center text-muted-foreground">
                    No API keys yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Guide</CardTitle>
          <CardDescription>
            Import CBOM scan JSON into any project from CI or scripts.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5 text-sm text-muted-foreground">
          <p className="text-foreground lg:whitespace-nowrap">
            Create a key and save the token when shown — every upload is{" "}
            <code className="text-xs">POST /api/v1/import</code> with Bearer token and multipart
            form.
          </p>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            <div className="flex min-w-0 flex-col gap-3">
              <h3 className="text-sm font-medium text-foreground">Mode 1 — New scan</h3>
              <p>
                <span className="font-medium text-foreground">When:</span> first time you upload a
                CBOM for a target in a project (or you want a separate scan line, starting at v1).
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <span className="font-medium text-foreground">Send</span>{" "}
                  <code className="text-xs">projectId</code> +{" "}
                  <code className="text-xs">file</code> (yang-pqc JSON).
                </li>
                <li>
                  <span className="font-medium text-foreground">Project id</span> — open{" "}
                  <span className="font-medium">Projects</span> and copy from the URL (
                  <code className="text-xs">/projects/&lt;id&gt;</code>).
                </li>
                <li>
                  <span className="font-medium text-foreground">You get</span> a new scan series at
                  version 1. The response <code className="text-xs">reportId</code> is the id of that
                  scan.
                </li>
              </ul>
              <GuideCurlExample command={CURL_NEW_SCAN} />
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              <h3 className="text-sm font-medium text-foreground">Mode 2 — New version</h3>
              <p>
                <span className="font-medium text-foreground">When:</span> you re-ran{" "}
                <code className="text-xs">yang-pqc scan</code> on the{" "}
                <span className="font-medium">same repo or path</span> and want v2, v3, … on an
                existing scan line (like <span className="font-medium">Import new version</span> in
                the app).
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <span className="font-medium text-foreground">Send</span>{" "}
                  <code className="text-xs">projectId</code>,{" "}
                  <code className="text-xs">newVersionOfScan</code>, and{" "}
                  <code className="text-xs">file</code>.
                </li>
                <li>
                  <span className="font-medium text-foreground">Scan id</span> — any version in that
                  series: scan page URL (
                  <code className="text-xs">…/scan/&lt;scanId&gt;</code>), or{" "}
                  <code className="text-xs">reportId</code> from an earlier API response.
                </li>
                <li>
                  <span className="font-medium text-foreground">Rules</span> — same{" "}
                  <code className="text-xs">target.path</code> or <code className="text-xs">target.url</code>{" "}
                  as the first import; <code className="text-xs">scanned_at</code> must be newer than
                  the previous version.
                </li>
              </ul>
              <GuideCurlExample command={CURL_NEW_VERSION} />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}