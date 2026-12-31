export type ImportVerifyStepStatus = "pass" | "warn" | "fail";

export type ImportVerifyStep = {
  id: string;
  label: string;
  status: ImportVerifyStepStatus;
  message: string;
};

export type ImportVerifyResult = {
  steps: ImportVerifyStep[];
  canImport: boolean;
  nextScanVersion?: number;
  duplicateReportId?: string;
};