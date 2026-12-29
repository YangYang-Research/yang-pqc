import { useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function displayNameFromFile(file: File): string {
  return file.name.replace(/\.json$/i, "").trim() || file.name;
}

export function ImportCbomForm({
  projectId,
  fieldIdPrefix = "",
  onImported,
  onDone,
}: {
  projectId: string;
  fieldIdPrefix?: string;
  onImported: () => void | Promise<void>;
  /** After successful import (e.g. close dialog). */
  onDone?: () => void;
}) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const fid = (id: string) => (fieldIdPrefix ? `${fieldIdPrefix}-${id}` : id);

  async function runImport() {
    setPending(true);
    try {
      const r = await api<{ reportId: string; duplicate: boolean }>("/api/imports/cbom", {
        method: "POST",
        body: JSON.stringify({
          json: text,
          displayName: name || undefined,
          projectId,
        }),
      });
      if (r.duplicate) {
        toast.message("Already imported", { description: r.reportId });
      } else {
        toast.success("Import complete", { description: r.reportId });
      }
      setText("");
      setName("");
      await onImported();
      onDone?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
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
        <Button disabled={pending || !text.trim()} onClick={() => void runImport()}>
          <Upload data-icon="inline-start" />
          {pending ? "Importing…" : "Import"}
        </Button>
      </div>
    </div>
  );
}