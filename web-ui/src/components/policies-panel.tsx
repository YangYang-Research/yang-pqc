import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PolicyPackBadge } from "@/components/policy-pack-badge";
import {
  PaginatedTableFooter,
  type TablePageSize,
} from "@/components/paginated-table-footer";
import { TableListToolbar } from "@/components/table-list-toolbar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type PolicyPackRow = {
  id: string;
  version: number;
  rule_count: number;
  merged: boolean;
};

type PolicyRuleYaml = {
  id: string;
  yaml: string;
};

type PolicyPackDetail = {
  id: string;
  version: number;
  yaml: string;
  rules: PolicyRuleYaml[];
};

function YamlBlock({ yaml }: { yaml: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
      {yaml}
    </pre>
  );
}

export function PoliciesPanel() {
  const [policies, setPolicies] = useState<PolicyPackRow[]>([]);
  const [defaultPack, setDefaultPack] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);
  const [detail, setDetail] = useState<PolicyPackDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const data = await api<{ default_policy_pack: string; policies: PolicyPackRow[] }>(
      "/api/policies",
    );
    setPolicies(data.policies);
    setDefaultPack(data.default_policy_pack);
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh()
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [refresh]);

  const openPack = useCallback(async (id: string) => {
    setDetailLoading(true);
    setSelectedRuleId(null);
    setDetail(null);
    try {
      const data = await api<PolicyPackDetail>(`/api/policies/${encodeURIComponent(id)}`);
      setDetail(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return policies;
    return policies.filter((p) => p.id.toLowerCase().includes(q));
  }, [policies, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filtered.length);
  const selectedRule = detail?.rules.find((r) => r.id === selectedRuleId) ?? null;
  const sheetOpen = detailLoading || detail !== null;

  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Policies</CardTitle>
          <CardDescription>
            Policy packs available for scans
            {defaultPack ? `. Default: ${defaultPack}.` : "."} Click a policy to view YAML.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <>
              {policies.length > 0 ? (
                <TableListToolbar
                  searchPlaceholder="Policy id…"
                  query={query}
                  onQueryChange={setQuery}
                  searchAriaLabel="Search policies"
                  pageSize={pageSize}
                  onPageSizeChange={setPageSize}
                />
              ) : null}
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Policy</TableHead>
                      <TableHead className="text-right">Version</TableHead>
                      <TableHead className="text-right">Rules</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {policies.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} className="h-24 text-center text-muted-foreground">
                          No policies found.
                        </TableCell>
                      </TableRow>
                    ) : filtered.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} className="h-16 text-center text-muted-foreground">
                          No policies match your search.
                        </TableCell>
                      </TableRow>
                    ) : (
                      pageItems.map((p) => (
                        <TableRow
                          key={p.id}
                          className="cursor-pointer"
                          onClick={() => void openPack(p.id)}
                        >
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              <PolicyPackBadge value={p.id} />
                              {p.merged ? (
                                <span className="text-xs text-muted-foreground">merged</span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{p.version}</TableCell>
                          <TableCell className="text-right tabular-nums">{p.rule_count}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              {filtered.length > 0 ? (
                <PaginatedTableFooter
                  rangeStart={rangeStart}
                  rangeEnd={rangeEnd}
                  total={filtered.length}
                  page={safePage}
                  pageCount={pageCount}
                  onPageChange={setPage}
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Sheet
        open={sheetOpen}
        onOpenChange={(open) => {
          if (!open) {
            setDetail(null);
            setSelectedRuleId(null);
            setDetailLoading(false);
          }
        }}
      >
        <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-xl">
          <SheetHeader className="shrink-0 gap-2 border-b pr-12 text-left">
            <SheetTitle>{selectedRule ? selectedRule.id : (detail?.id ?? "Policy")}</SheetTitle>
            <SheetDescription>
              {selectedRule
                ? `Rule YAML from ${detail?.id ?? "policy"}.`
                : "Policy pack YAML. Click a rule to view that rule as YAML."}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">
            {detailLoading || !detail ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-40 w-full" />
              </div>
            ) : selectedRule ? (
              <div className="flex flex-col gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-fit"
                  onClick={() => setSelectedRuleId(null)}
                >
                  <ArrowLeft data-icon="inline-start" />
                  Back to policy
                </Button>
                <YamlBlock yaml={selectedRule.yaml} />
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div>
                  <p className="mb-2 text-sm font-medium">Rules</p>
                  {detail.rules.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No rules in this pack file.</p>
                  ) : (
                    <div className="overflow-hidden rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Rule</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.rules.map((rule) => (
                            <TableRow
                              key={rule.id}
                              className="cursor-pointer"
                              onClick={() => setSelectedRuleId(rule.id)}
                            >
                              <TableCell className="font-mono text-xs">{rule.id}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
                <YamlBlock yaml={detail.yaml} />
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}