import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { FindingStatusSelect } from "@/components/finding-status-select";
import { FindingToneBadge } from "@/components/finding-tone-badge";
import {
  formatFindingJsonList,
  locationLabelFromJson,
  locationSnippetFromJson,
  parseFindingDetailJson,
  type StoredKeyProfile,
  type StoredPlaybook,
} from "@/lib/finding-display";
import { normalizeFindingStatus, type FindingWorkflowStatusValue } from "@/lib/finding-status";
import type { FindingWorkflowPatch } from "@/lib/finding-workflow";
import type { ScanFindingRow } from "@/lib/scan-finding";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";

function DetailRow({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-1 py-2 text-sm sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3",
        className,
      )}
    >
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function SnippetBlock({ text }: { text: string }) {
  return (
    <DetailRow label="Snippet">
      <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-sm leading-relaxed whitespace-pre-wrap">
        {text}
      </pre>
    </DetailRow>
  );
}

function KeyProfileSection({ profile }: { profile: StoredKeyProfile }) {
  const rows: Array<[string, string]> = [];
  if (profile.label) rows.push(["Label", profile.label]);
  if (profile.kind) rows.push(["Kind", profile.kind]);
  if (profile.grade) rows.push(["Grade", profile.grade]);
  if (profile.bits !== undefined) rows.push(["Bits", String(profile.bits)]);
  if (profile.curve) rows.push(["Curve", profile.curve]);
  if (profile.pq_algorithm) rows.push(["PQ algorithm", profile.pq_algorithm]);
  if (rows.length === 0) return null;
  return (
    <div className="mb-4 space-y-1">
      <p className="mb-2 text-sm text-muted-foreground">Key profile</p>
      <dl>
        {rows.map(([label, value]) => (
          <DetailRow key={label} label={label}>
            {value}
          </DetailRow>
        ))}
      </dl>
    </div>
  );
}

function PlaybookSection({ playbook }: { playbook: StoredPlaybook }) {
  const stackHints =
    playbook.stacks &&
    Object.entries(playbook.stacks).filter(([, value]) => value?.trim());
  return (
    <div className="mb-4 space-y-3">
      <p className="text-sm text-muted-foreground">Playbook</p>
      {playbook.summary?.trim() ? (
        <p className="text-sm leading-relaxed">{playbook.summary.trim()}</p>
      ) : null}
      {playbook.steps && playbook.steps.length > 0 ? (
        <ol className="list-decimal space-y-2 pl-4 text-sm text-muted-foreground">
          {playbook.steps.map((step) => (
            <li key={step} className="leading-relaxed">
              {step}
            </li>
          ))}
        </ol>
      ) : null}
      {stackHints && stackHints.length > 0 ? (
        <dl>
          {stackHints.map(([stack, hint]) => (
            <DetailRow key={stack} label={stack}>
              {hint}
            </DetailRow>
          ))}
        </dl>
      ) : null}
      {playbook.agent_prompt?.trim() ? (
        <div>
          <p className="mb-2 text-sm text-muted-foreground">Agent prompt</p>
          <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {playbook.agent_prompt.trim()}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

function ActionSection({
  finding,
  onWorkflowChange,
  statusDisabled,
}: {
  finding: ScanFindingRow;
  onWorkflowChange?: (patch: FindingWorkflowPatch) => void | Promise<void>;
  statusDisabled?: boolean;
}) {
  const [status, setStatus] = useState<FindingWorkflowStatusValue>(() =>
    normalizeFindingStatus(finding.status),
  );
  const [note, setNote] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const saved = useMemo(() => {
    const stored = parseFindingDetailJson(finding.detail_json);
    return {
      status: normalizeFindingStatus(finding.status),
      note: stored?.workflow?.note ?? "",
      expiresAt: stored?.workflow?.accepted_risk_expires_at ?? "",
    };
  }, [finding.detail_json, finding.finding_id, finding.status]);

  useEffect(() => {
    setStatus(saved.status);
    setNote(saved.note);
    setExpiresAt(saved.expiresAt);
  }, [saved]);

  const dirty =
    status !== saved.status ||
    note !== saved.note ||
    expiresAt !== saved.expiresAt;

  const save = useCallback(async () => {
    if (!onWorkflowChange || !dirty) return;
    const patch: FindingWorkflowPatch = {
      status,
      workflow_note: note,
    };
    if (status === "accepted_risk") {
      patch.accepted_risk_expires_at = expiresAt.trim() ? expiresAt.trim() : null;
    }
    await onWorkflowChange(patch);
  }, [dirty, expiresAt, note, onWorkflowChange, status]);

  if (!onWorkflowChange) return null;

  const showExpiration = status === "accepted_risk";
  const noteId = `workflow-note-${finding.finding_id}`;
  const expiresId = `workflow-expires-${finding.finding_id}`;

  return (
    <div className="mt-6 space-y-4 border-t pt-4">
      <p className="text-sm text-muted-foreground">Action</p>
      <div className="space-y-2">
        <Label htmlFor={`workflow-status-${finding.finding_id}`}>Status</Label>
        <FindingStatusSelect
          value={status}
          disabled={statusDisabled}
          onValueChange={setStatus}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={noteId}>Note</Label>
        <Textarea
          id={noteId}
          value={note}
          disabled={statusDisabled}
          placeholder="Rationale or follow-up…"
          className="min-h-20 bg-white"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      {showExpiration ? (
        <div className="space-y-2">
          <Label htmlFor={expiresId}>Expiration</Label>
          <Input
            id={expiresId}
            type="date"
            value={expiresAt}
            disabled={statusDisabled}
            className="w-full max-w-[11rem] bg-white"
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        </div>
      ) : null}
      <Button
        type="button"
        size="sm"
        disabled={statusDisabled || !dirty}
        onClick={() => void save()}
      >
        Save
      </Button>
    </div>
  );
}

function FindingDetailBody({
  finding,
  onWorkflowChange,
  statusDisabled,
}: {
  finding: ScanFindingRow;
  onWorkflowChange?: (patch: FindingWorkflowPatch) => void | Promise<void>;
  statusDisabled?: boolean;
}) {
  const stored = parseFindingDetailJson(finding.detail_json);
  const snippet = locationSnippetFromJson(finding.location_json);
  return (
    <>
      <dl>
        <DetailRow label="Location">{locationLabelFromJson(finding.location_json)}</DetailRow>
      </dl>
      {snippet ? <SnippetBlock text={snippet} /> : null}
      <dl>
        <DetailRow label="Source">{finding.source || "—"}</DetailRow>
        <DetailRow label="Algorithm">{finding.algorithm?.trim() || "—"}</DetailRow>
        <DetailRow label="Role">{finding.role?.trim() || "—"}</DetailRow>
        <DetailRow label="Violation">
          {formatFindingJsonList(finding.policy_violations_json)}
        </DetailRow>
        <DetailRow label="Recommend">
          {formatFindingJsonList(finding.recommended_json)}
        </DetailRow>
        {stored?.source_scope ? (
          <DetailRow label="Source scope">{stored.source_scope}</DetailRow>
        ) : null}
        {stored?.compliance_tier ? (
          <DetailRow label="Compliance tier">{stored.compliance_tier}</DetailRow>
        ) : null}
        <DetailRow label="PQ impact">{finding.post_quantum_impact || "—"}</DetailRow>
        <DetailRow label="NIST status">{finding.nist_status || "—"}</DetailRow>
        {finding.notes?.trim() ? <DetailRow label="Notes">{finding.notes.trim()}</DetailRow> : null}
      </dl>
      {stored?.key_profile ? <KeyProfileSection profile={stored.key_profile} /> : null}
      <dl>
        <DetailRow label="Fingerprint">
          <span className="font-mono text-xs break-all">{finding.fingerprint}</span>
        </DetailRow>
      </dl>
      {stored?.playbook ? <PlaybookSection playbook={stored.playbook} /> : null}
      <ActionSection
        finding={finding}
        onWorkflowChange={onWorkflowChange}
        statusDisabled={statusDisabled}
      />
    </>
  );
}

export function FindingDetailPanel({
  finding,
  onWorkflowChange,
  statusDisabled,
  variant = "card",
  className,
}: {
  finding: ScanFindingRow | null;
  onWorkflowChange?: (patch: FindingWorkflowPatch) => void | Promise<void>;
  statusDisabled?: boolean;
  variant?: "card" | "sheet";
  className?: string;
}) {
  if (!finding) {
    if (variant === "sheet") return null;
    return (
      <Card className={cn("h-full", className)}>
        <CardHeader>
          <CardTitle className="text-base">Finding</CardTitle>
          <CardDescription>Select a row in the table to view details.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const title = finding.pqc_label?.trim() || finding.rule_id;

  const headerBadges = (
    <div className="flex flex-wrap items-center gap-2">
      <FindingToneBadge kind="priority" value={finding.priority} />
      <FindingToneBadge kind="severity" value={finding.severity} />
    </div>
  );

  if (variant === "sheet") {
    return (
      <div className={cn("flex h-full flex-col overflow-hidden", className)}>
        <SheetHeader className="shrink-0 gap-3 border-b pr-12 text-left">
          <div className="space-y-1">
            <SheetTitle className="text-base leading-snug">Finding review</SheetTitle>
            <p className="font-mono text-xs text-muted-foreground">{finding.rule_id}</p>
          </div>
          {headerBadges}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2">
          <FindingDetailBody
            finding={finding}
            onWorkflowChange={onWorkflowChange}
            statusDisabled={statusDisabled}
          />
        </div>
      </div>
    );
  }

  return (
    <Card className={cn("flex max-h-[min(70vh,40rem)] flex-col overflow-hidden", className)}>
      <CardHeader className="shrink-0 gap-3 border-b">
        <div className="space-y-1">
          <CardTitle className="text-base leading-snug">{title}</CardTitle>
          <CardDescription className="font-mono text-xs">{finding.rule_id}</CardDescription>
        </div>
        {headerBadges}
      </CardHeader>
      <CardContent className="min-h-0 flex-1 overflow-y-auto pt-4">
        <FindingDetailBody
          finding={finding}
          onWorkflowChange={onWorkflowChange}
          statusDisabled={statusDisabled}
        />
      </CardContent>
    </Card>
  );
}