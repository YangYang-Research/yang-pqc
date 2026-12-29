import { DashboardContent } from "@/components/dashboard1";

/** dashboard1 block content inside ApplicationShell1 (no duplicate sidebar). */
export function DashboardView() {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-xl border bg-background">
      <DashboardContent />
    </div>
  );
}