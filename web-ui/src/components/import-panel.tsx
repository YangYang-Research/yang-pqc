import type { ProjectRow } from "@/lib/api";
import { storeProjectId } from "@/lib/project-storage";
import { ImportProjectBody } from "@/components/import-project-body";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function ImportPanel({
  projects,
  projectId,
  onProjectIdChange,
  onImported,
}: {
  projects: ProjectRow[];
  projectId: string;
  onProjectIdChange: (id: string) => void;
  onImported: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Import scan</CardTitle>
        <CardDescription>Upload a scan report file (.json).</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="import-project">Project</FieldLabel>
            <Select
              value={projectId}
              onValueChange={(id) => {
                onProjectIdChange(id);
                storeProjectId(id);
              }}
            >
              <SelectTrigger id="import-project" className="max-w-md">
                <SelectValue placeholder="Select project" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </FieldGroup>
        <ImportProjectBody
          key={projectId}
          projectId={projectId}
          fieldIdPrefix="import-page"
          onImported={onImported}
        />
      </CardContent>
    </Card>
  );
}