import { api, type ProjectRow } from "@/lib/api";
import { storeProjectId } from "@/lib/project-storage";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function ActiveProjectSelect({
  projects,
  projectId,
  onProjectId,
}: {
  projects: ProjectRow[];
  projectId: string | null;
  onProjectId: (id: string) => void;
}) {
  if (projects.length === 0) {
    return <span className="text-sm text-muted-foreground">No project</span>;
  }

  return (
    <Select
      value={projectId ?? undefined}
      onValueChange={(id) => {
        onProjectId(id);
        storeProjectId(id);
      }}
    >
      <SelectTrigger className="w-[min(100%,16rem)]" size="sm">
        <SelectValue placeholder="Project" />
      </SelectTrigger>
      <SelectContent>
        {projects.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}