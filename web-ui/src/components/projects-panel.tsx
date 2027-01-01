import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FolderKanban, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, type ProjectRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format-datetime";
import { projectDetailPath } from "@/lib/project-paths";
import { CreateProjectDialog } from "@/components/create-project-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  PaginatedTableFooter,
  type TablePageSize,
} from "@/components/paginated-table-footer";
import { TableListToolbar } from "@/components/table-list-toolbar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

export function ProjectsPanel({
  projects,
  onRefresh,
  readOnly = false,
}: {
  projects: ProjectRow[];
  onRefresh: () => Promise<void>;
  readOnly?: boolean;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q),
    );
  }, [projects, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filtered.length);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 overflow-auto">
      <div className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            Organize CBOM scans by product or repository.
          </p>
        </div>
        {readOnly ? null : <CreateProjectDialog onCreated={async () => onRefresh()} />}
      </div>
      <div className="flex flex-col gap-4">
        <TableListToolbar
          searchPlaceholder="Name, description…"
          query={query}
          onQueryChange={setQuery}
          searchAriaLabel="Search projects"
          pageSize={projects.length > 0 ? pageSize : undefined}
          onPageSizeChange={projects.length > 0 ? setPageSize : undefined}
        />
        <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Scans</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="w-12 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageItems.map((p) => (
              <TableRow
                key={p.id}
                className="cursor-pointer"
                onClick={() => navigate(projectDetailPath(p.id))}
              >
                <TableCell className="font-medium">
                  <span className="flex items-center gap-2">
                    <FolderKanban className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{p.name}</span>
                  </span>
                </TableCell>
                <TableCell className="max-w-md truncate text-muted-foreground">
                  {p.description ?? "—"}
                </TableCell>
                <TableCell className="text-right">{p.report_count}</TableCell>
                <TableCell className="text-muted-foreground" title={p.created_at}>
                  {formatDateTime(p.created_at)}
                </TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  {readOnly ? null : (
                    <ProjectRowActions project={p} onRefresh={onRefresh} />
                  )}
                </TableCell>
              </TableRow>
            ))}
            {projects.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center">
                  <p className="text-muted-foreground">No projects yet.</p>
                  {readOnly ? null : (
                    <div className="mt-4 flex justify-center">
                      <CreateProjectDialog onCreated={async () => onRefresh()} />
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
            {projects.length > 0 && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No projects match your search.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        </div>
        <PaginatedTableFooter
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          total={filtered.length}
          page={safePage}
          pageCount={pageCount}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}

function ProjectRowActions({
  project,
  onRefresh,
}: {
  project: ProjectRow;
  onRefresh: () => Promise<void>;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [pending, setPending] = useState(false);

  function openEdit() {
    setName(project.name);
    setDescription(project.description ?? "");
    setEditOpen(true);
  }

  async function saveEdit() {
    setPending(true);
    try {
      await api(`/api/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name,
          description: description || undefined,
        }),
      });
      toast.success("Project updated");
      setEditOpen(false);
      await onRefresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    setPending(true);
    try {
      await api(`/api/projects/${project.id}`, { method: "DELETE" });
      toast.success("Project deleted");
      setDeleteOpen(false);
      await onRefresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Project actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={openEdit}>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
            <Trash2 className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit project</DialogTitle>
            <DialogDescription>Update name or description.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`edit-name-${project.id}`}>Name</FieldLabel>
              <Input
                id={`edit-name-${project.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`edit-desc-${project.id}`}>Description</FieldLabel>
              <Textarea
                id={`edit-desc-${project.id}`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button disabled={pending || !name.trim()} onClick={() => saveEdit()}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project?</AlertDialogTitle>
            <AlertDialogDescription>
              Deletes <span className="font-medium text-foreground">{project.name}</span> and{" "}
              {project.report_count} scan report{project.report_count === 1 ? "" : "s"}. Cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {pending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}