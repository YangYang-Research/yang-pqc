import { useState } from "react";
import { Upload } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { ImportVerifyResult } from "@/lib/import-verify";
import { scanDetailPath } from "@/lib/project-paths";
import { scanVersionLabel } from "@/lib/scan-version";
import { ImportVerifyDialog } from "@/components/import-verify-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function displayNameFromFile(file: File): string {
  return file.name.replace(/\.json$/i, "").trim() || file.name;
}

export function ImportCbomForm({
  projectId,
  newVersionOfScan,
  fieldIdPrefix = "",
  onImported,
  onDone,
}: {
  projectId: string;
  /** When set, import bumps the scan series (v2, v3, …). Omitted => new scan at v1. */
  newVersionOfScan?: string;
  /** @deprecated Server verify uses series root policy from DB. */
  seriesRootPolicyPack?: string | null;
  fieldIdPrefix?: string;
  onImported?: (result: {
    reportId: string;
    scanVersion?: number;
    isDuplicate?: boolean;
  }) => void | Promise<void>;
  /** After successful import (e.g. close dialog). */
  onDone?: () => void;
}) {
  const navigate = useNavigate();
  const isNewVersion = Boolean(newVersionOfScan?.trim());
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<ImportVerifyResult | null>(null);
  const fid = (id: string) => (fieldIdPrefix ? `${fieldIdPrefix}-${id}` : id);

  async function runImport() {
    setPending(true);
    try {
      const r = await api<{
        reportId: string;
        duplicate: boolean;
        scanVersion?: number;
        sameTargetLatestReportId?: string;
      }>("/api/imports/cbom", {
        method: "POST",
        body: JSON.stringify({
          json: text,
          displayName: name || undefined,
          projectId,
          newVersionOfScan: isNewVersion ? newVersionOfScan : undefined,
        }),
      });
      if (r.duplicate) {
        const ver =
          r.scanVersion != null ? scanVersionLabel(r.scanVersion) : null;
        toast.message(ver ? `Already imported as ${ver}` : "Already imported", {
          description: isNewVersion
            ? "Scan again and upload a new JSON (later scanned_at)."
            : "For the next version: open that scan → Import new version.",
        });
      } else {
        toast.success(isNewVersion ? "New version imported" : "Import complete", {
          description:
            r.scanVersion != null
              ? `${r.reportId} · ${scanVersionLabel(r.scanVersion)}`
              : r.reportId,
        });
        if (
          !isNewVersion &&
          r.scanVersion === 1 &&
          r.sameTargetLatestReportId &&
          r.sameTargetLatestReportId !== r.reportId
        ) {
          toast.warning("Same target — saved as another v1 scan", {
            description: "Use Import new version on the original scan for v2.",
          });
        }
      }
      setText("");
      setName("");
      setVerifyOpen(false);
      setVerifyResult(null);
      await onImported?.({
        reportId: r.reportId,
        scanVersion: r.scanVersion,
        isDuplicate: r.duplicate,
      });
      onDone?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  async function openVerify() {
    setVerifyOpen(true);
    setVerifyLoading(true);
    setVerifyResult(null);
    try {
      const result = await api<ImportVerifyResult>("/api/imports/cbom/verify", {
        method: "POST",
        body: JSON.stringify({
          json: text,
          projectId,
          newVersionOfScan: isNewVersion ? newVersionOfScan : undefined,
        }),
      });
      setVerifyResult(result);
    } catch (e) {
      setVerifyOpen(false);
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setVerifyLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={fid("cbom-file")}>Upload file</FieldLabel>
          <Input
            id={fid("cbom-file")}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setName(displayNameFromFile(f));
              void f.text().then(setText);
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={fid("display-name")}>Display name</FieldLabel>
          <FieldDescription>From uploaded file name; you can edit before import.</FieldDescription>
          <Input
            id={fid("display-name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ypqc-cbom-my-repo-main"
          />
        </Field>
      </FieldGroup>
      <div className="flex justify-end gap-2">
        <Button disabled={pending || verifyLoading || !text.trim()} onClick={() => void openVerify()}>
          <Upload data-icon="inline-start" />
          {pending ? "Importing…" : isNewVersion ? "Import new version" : "Import"}
        </Button>
      </div>

      <ImportVerifyDialog
        open={verifyOpen}
        onOpenChange={(open) => {
          setVerifyOpen(open);
          if (!open) setVerifyResult(null);
        }}
        loading={verifyLoading}
        steps={verifyResult?.steps ?? null}
        canImport={verifyResult?.canImport ?? false}
        duplicateReportId={verifyResult?.duplicateReportId}
        pendingImport={pending}
        onConfirm={() => void runImport()}
        onOpenDuplicateScan={() => {
          const id = verifyResult?.duplicateReportId;
          if (!id) return;
          setVerifyOpen(false);
          setVerifyResult(null);
          onDone?.();
          navigate(scanDetailPath(projectId, id));
        }}
      />
    </div>
  );
}