import { useEffect, useMemo, useState } from "react";
import { ImportCbomForm } from "@/components/import-cbom-form";
import { api, type ReportRow } from "@/lib/api";
import { scanVersionLabel } from "@/lib/scan-version";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export function ImportProjectBody({
  projectId,
  fieldIdPrefix = "import",
  onImported,
  onDone,
}: {
  projectId: string;
  fieldIdPrefix?: string;
  onImported?: () => void | Promise<void>;
  onDone?: () => void;
}) {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [importAs, setImportAs] = useState<"new" | "version">("new");
  const [versionParentId, setVersionParentId] = useState("");

  useEffect(() => {
    setImportAs("new");
    setVersionParentId("");
    if (!projectId) {
      setReports([]);
      return;
    }
    setReportsLoading(true);
    void api<{ reports: ReportRow[] }>(
      `/api/reports?project_id=${encodeURIComponent(projectId)}`,
    )
      .then((data) => {
        setReports(data.reports);
        if (data.reports[0]) {
          setVersionParentId(
            data.reports[0].series_root_report_id ?? data.reports[0].id,
          );
        }
      })
      .catch(() => setReports([]))
      .finally(() => setReportsLoading(false));
  }, [projectId]);

  const versionParent = useMemo(
    () =>
      reports.find(
        (r) => (r.series_root_report_id ?? r.id) === versionParentId,
      ),
    [reports, versionParentId],
  );

  const newVersionOfScan =
    importAs === "version" && versionParentId ? versionParentId : undefined;

  return (
    <div className="flex flex-col gap-4">
      <FieldGroup>
        {reportsLoading ? (
          <Skeleton className="h-9 max-w-md" />
        ) : reports.length > 0 ? (
          <>
            <Field>
              <FieldLabel htmlFor={`${fieldIdPrefix}-import-as`}>Import as</FieldLabel>
              <Select
                value={importAs}
                onValueChange={(v) => setImportAs(v as "new" | "version")}
              >
                <SelectTrigger id={`${fieldIdPrefix}-import-as`} className="max-w-md">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">New scan (v1)</SelectItem>
                  <SelectItem value="version">New version of existing scan</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {importAs === "version" ? (
              <Field>
                <FieldLabel htmlFor={`${fieldIdPrefix}-series`}>
                  Scan series (root)
                </FieldLabel>
                <Select value={versionParentId} onValueChange={setVersionParentId}>
                  <SelectTrigger id={`${fieldIdPrefix}-series`} className="max-w-md">
                    <SelectValue placeholder="Select scan series" />
                  </SelectTrigger>
                  <SelectContent>
                    {reports.map((r) => {
                      const rootId = r.series_root_report_id ?? r.id;
                      const count = r.version_count ?? 1;
                      return (
                        <SelectItem key={rootId} value={rootId}>
                          <span className="truncate">
                            {r.display_name} · root
                            {count > 1 ? ` · ${count} versions` : ""}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Import adds the next version in this series (latest{" "}
                  {scanVersionLabel(versionParent?.scan_version ?? 1)}). Same target;
                  scanned time must be after that version.
                </FieldDescription>
              </Field>
            ) : null}
          </>
        ) : null}
      </FieldGroup>
      <ImportCbomForm
        key={`${projectId}-${importAs}-${versionParentId}`}
        projectId={projectId}
        newVersionOfScan={newVersionOfScan}
        seriesRootPolicyPack={versionParent?.series_root_policy_pack}
        fieldIdPrefix={fieldIdPrefix}
        onImported={onImported}
        onDone={onDone}
      />
    </div>
  );
}