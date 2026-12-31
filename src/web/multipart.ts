import type { IncomingMessage } from "node:http";

export type MultipartFile = {
  name: string;
  filename: string;
  data: Buffer;
};

export type MultipartForm = {
  fields: Record<string, string>;
  files: Record<string, MultipartFile>;
};

function parseContentDisposition(header: string): { name?: string; filename?: string } {
  const out: { name?: string; filename?: string } = {};
  for (const piece of header.split(";")) {
    const trimmed = piece.trim();
    const nameMatch = /^name="([^"]*)"/.exec(trimmed);
    if (nameMatch) {
      out.name = nameMatch[1];
      continue;
    }
    const fileMatch = /^filename="([^"]*)"/.exec(trimmed);
    if (fileMatch) out.filename = fileMatch[1];
  }
  return out;
}

export async function readMultipartForm(
  req: IncomingMessage,
  limit = 32 * 1024 * 1024,
): Promise<MultipartForm> {
  const contentType = req.headers["content-type"] ?? "";
  const boundaryMatch = /boundary=(.+)$/i.exec(contentType);
  if (!contentType.includes("multipart/form-data") || !boundaryMatch) {
    throw new Error("Expected multipart/form-data");
  }
  const boundary = boundaryMatch[1]!.replace(/^"|"$/g, "");
  const delimiter = `--${boundary}`;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > limit) throw new Error("Request body too large");
    chunks.push(buf);
  }
  const body = Buffer.concat(chunks);
  const fields: Record<string, string> = {};
  const files: Record<string, MultipartFile> = {};

  const rawParts = body.toString("binary").split(delimiter);
  for (const rawPart of rawParts) {
    let part = rawPart;
    if (part.startsWith("\r\n")) part = part.slice(2);
    if (part === "--\r\n" || part === "--" || part === "\r\n" || !part.trim()) continue;
    if (part.endsWith("--\r\n")) part = part.slice(0, -4);
    else if (part.endsWith("\r\n")) part = part.slice(0, -2);

    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd < 0) continue;
    const headerBlock = part.slice(0, headerEnd);
    const content = part.slice(headerEnd + 4);
    const dispLine = headerBlock.split("\r\n").find((l) => l.toLowerCase().startsWith("content-disposition:"));
    if (!dispLine) continue;
    const disp = parseContentDisposition(dispLine.slice("content-disposition:".length).trim());
    if (!disp.name) continue;

    const data = Buffer.from(content, "binary");
    if (disp.filename !== undefined) {
      files[disp.name] = {
        name: disp.name,
        filename: disp.filename || "upload.bin",
        data,
      };
    } else {
      fields[disp.name] = data.toString("utf8");
    }
  }

  return { fields, files };
}

export function pickProjectId(fields: Record<string, string>): string | undefined {
  return (
    fields.projectId?.trim() ||
    fields.project_id?.trim() ||
    fields.projectid?.trim() ||
    undefined
  );
}

export function pickNewVersionOfScan(fields: Record<string, string>): string | undefined {
  return (
    fields.newVersionOfScan?.trim() ||
    fields.new_version_of_scan?.trim() ||
    fields.newVersionOfReportId?.trim() ||
    fields.new_version_of_report_id?.trim() ||
    undefined
  );
}