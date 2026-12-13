import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { csvAttachmentResponse } from "@/lib/csv";
import {
  buildExportCsv,
  isExportDataset,
} from "@/lib/queries/exports";

type RouteContext = {
  params: Promise<{ dataset: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const viewer = await getViewer();
  if (!viewer) {
    return NextResponse.json({ error: "Sign-in required" }, { status: 401 });
  }

  const { dataset } = await context.params;
  if (!isExportDataset(dataset)) {
    return NextResponse.json(
      { error: "Unknown export. Use clients, projects, or campaigns." },
      { status: 404 },
    );
  }

  // buildExportCsv → envSql → getActiveEnvironment() is locked to the
  // session role (owner/liveuser → live, dev/sandboxuser → sandbox).
  const { filename, csv } = await buildExportCsv(dataset);
  return csvAttachmentResponse(filename, csv);
}
