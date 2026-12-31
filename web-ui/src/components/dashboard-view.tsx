import { PortfolioDashboard } from "@/components/portfolio-dashboard";

/** Portfolio CBOM overview inside ApplicationShell1. */
export function DashboardView() {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-background">
      <PortfolioDashboard />
    </div>
  );
}