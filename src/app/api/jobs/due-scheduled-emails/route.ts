import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { applyCampaignDateTransitions } from "@/lib/campaign-lifecycle";
import { processDueScheduledCampaignEmails } from "@/lib/campaign-scheduled-send";

/**
 * Cron-friendly local MVP entry: process due scheduled campaign emails
 * for the signed-in environment, then apply end-date closeout.
 *
 * Example (while `npm run dev` is up, after signing in and copying the
 * session cookie, or from a browser fetch while logged in):
 *   POST /api/jobs/due-scheduled-emails
 */
export async function POST() {
  const viewer = await getViewer();
  if (!viewer) {
    return NextResponse.json({ error: "Sign-in required" }, { status: 401 });
  }

  const scheduled = await processDueScheduledCampaignEmails();
  const transitions = await applyCampaignDateTransitions();

  return NextResponse.json({
    ok: true,
    scheduled,
    transitions,
  });
}

export async function GET() {
  return POST();
}
