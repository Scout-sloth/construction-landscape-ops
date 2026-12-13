import { ensureSeedUsers } from "./auth";
import { newId, sql } from "./db";
import { sharedTables } from "./tables";

const CONSTRUCTION_STAGES = [
  { name: "Inquiry", checklist: "Capture scope; schedule site visit" },
  { name: "Site visit", checklist: "Measure; photo documentation" },
  { name: "Estimate", checklist: "Draft estimate; send for review" },
  { name: "Contract", checklist: "Sign contract; collect deposit" },
  { name: "Permits", checklist: "File permits; schedule inspections" },
  { name: "Build", checklist: "Mobilize crew; track change orders" },
  { name: "Punch list", checklist: "Walkthrough; resolve leftovers" },
  { name: "Complete", checklist: "Final invoice; warranty packet" },
];

const LANDSCAPING_STAGES = [
  { name: "Inquiry", checklist: "Capture lot notes; preferred plants" },
  { name: "Design consult", checklist: "Sketch concept; confirm budget" },
  { name: "Proposal", checklist: "Send proposal; revise materials" },
  { name: "Contract", checklist: "Sign agreement; schedule install" },
  { name: "Prep & materials", checklist: "Order plants; stage hardscape" },
  { name: "Install", checklist: "Planting; irrigation; hardscape" },
  { name: "Walkthrough", checklist: "Client review; care instructions" },
  { name: "Complete", checklist: "Final invoice; maintenance offer" },
];

export async function ensureSeedData(): Promise<void> {
  await ensureSeedUsers();
  const shared = sharedTables();

  const templates = await sql<{ count: string }>(
    `select count(*)::text as count from ${shared.workflow_templates}`,
  );
  if (Number(templates[0]?.count ?? 0) === 0) {
    await seedTemplate(
      "Construction standard",
      "construction",
      "Reusable build lifecycle from inquiry through completion.",
      CONSTRUCTION_STAGES,
    );
    await seedTemplate(
      "Landscaping standard",
      "landscaping",
      "Design-to-install workflow for landscape jobs.",
      LANDSCAPING_STAGES,
    );
  }

  const integrations = await sql<{ count: string }>(
    `select count(*)::text as count from ${shared.integrations}`,
  );
  if (Number(integrations[0]?.count ?? 0) === 0) {
    const rows: [string, string, string, string][] = [
      [
        "email",
        "Email",
        "coming_later",
        "Outbound email via Resend when RESEND_API_KEY and RESEND_FROM are set.",
      ],
      [
        "sms",
        "SMS",
        "coming_later",
        "Crew and client texting will plug into this surface later.",
      ],
      [
        "sharepoint",
        "SharePoint",
        "coming_later",
        "Document libraries and job folders arrive in a later release.",
      ],
    ];
    for (const [key, name, status, description] of rows) {
      await sql(
        `insert into ${shared.integrations} (id, key, name, status, description)
         values ($1, $2, $3, $4, $5)`,
        [newId(), key, name, status, description],
      );
    }
  }
}

async function seedTemplate(
  name: string,
  trade: string,
  description: string,
  stages: { name: string; checklist: string }[],
): Promise<void> {
  const shared = sharedTables();
  const id = newId();
  await sql(
    `insert into ${shared.workflow_templates} (id, name, trade, description)
     values ($1, $2, $3, $4)`,
    [id, name, trade, description],
  );
  for (const [index, stage] of stages.entries()) {
    await sql(
      `insert into ${shared.workflow_template_stages} (id, template_id, name, sort_order, checklist)
       values ($1, $2, $3, $4, $5)`,
      [newId(), id, stage.name, index + 1, stage.checklist],
    );
  }
}
