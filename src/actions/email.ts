"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import {
  createClientMailSend,
  deleteClientMailSend,
  markClientMailSendDelivered,
} from "@/lib/email/client-mail";
import {
  deliverCampaignEmails as blastCampaignEmails,
  type CampaignEmailRecipient,
} from "@/lib/email/campaign-delivery";
import { isEmailConfigured } from "@/lib/email";
import { getActiveEnvironment } from "@/lib/environment";
import { envSql } from "@/lib/repo";
import type { ClientEmailSendSource } from "@/lib/types";

export type { CampaignEmailRecipient };
export { blastCampaignEmails as deliverCampaignEmails };

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

type ContactRecipient = CampaignEmailRecipient;

async function loadContactRecipient(
  contactId: string,
): Promise<ContactRecipient | null> {
  const contacts = await envSql<ContactRecipient>((t) => ({
    text: `select id, name, email from ${t.contacts} where id = $1`,
    params: [contactId],
  }));
  return contacts[0] ?? null;
}

async function deliverToContact(input: {
  contact: ContactRecipient;
  subject: string;
  body: string;
  createdBy: string;
  source: ClientEmailSendSource;
  projectId?: string | null;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  if (!input.contact.email.trim()) {
    return { ok: false, error: "missing_to" };
  }
  const environment = await getActiveEnvironment();
  const sendId = newId();
  await createClientMailSend(
    {
      id: sendId,
      contactId: input.contact.id,
      projectId: input.projectId ?? null,
      source: input.source,
      subject: input.subject,
      body: input.body,
      createdBy: input.createdBy,
    },
    environment,
  );
  const blast = await blastCampaignEmails({
    recipients: [input.contact],
    subject: input.subject,
    body: input.body,
    createdBy: input.createdBy,
    environment,
    replyRouteId: sendId,
  });
  if (blast.sent > 0 && blast.messageIds[0]) {
    await markClientMailSendDelivered(sendId, blast.messageIds[0], environment);
    return { ok: true, messageId: blast.messageIds[0] };
  }
  await deleteClientMailSend(sendId, environment);
  return { ok: false, error: "send_failed" };
}

/** Production send from a client detail page. Recipient is always contact.email. */
export async function sendContactEmail(formData: FormData) {
  const viewer = await requireViewer();
  const contactId = str(formData, "contact_id");
  if (!contactId) throw new Error("Contact is required");

  if (!isEmailConfigured()) {
    redirect(`/crm/${contactId}?email=error&reason=not_configured`);
  }

  const contact = await loadContactRecipient(contactId);
  if (!contact) throw new Error("Contact not found in this environment");

  const subject = str(formData, "subject");
  const body = str(formData, "body");

  if (!contact.email.trim()) {
    redirect(`/crm/${contactId}?email=error&reason=missing_to`);
  }
  if (!subject || !body) {
    redirect(`/crm/${contactId}?email=error&reason=missing_fields`);
  }

  const result = await deliverToContact({
    contact,
    subject,
    body,
    createdBy: viewer.sub,
    source: "client",
  });

  if (!result.ok) {
    redirect(`/crm/${contactId}?email=error&reason=${result.error}`);
  }

  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
  redirect(`/crm/${contactId}?email=sent`);
}

/**
 * Project send when the job is linked to a client. Recipient is that
 * client's record email — never a free-typed address.
 */
export async function sendProjectEmail(formData: FormData) {
  const viewer = await requireViewer();
  const projectId = str(formData, "project_id");
  if (!projectId) throw new Error("Project is required");

  if (!isEmailConfigured()) {
    redirect(`/projects/${projectId}?email=error&reason=not_configured`);
  }

  const projects = await envSql<{
    id: string;
    contact_id: string | null;
  }>((t) => ({
    text: `select id, contact_id from ${t.projects} where id = $1`,
    params: [projectId],
  }));
  const project = projects[0];
  if (!project) throw new Error("Project not found in this environment");

  if (!project.contact_id) {
    redirect(`/projects/${projectId}?email=error&reason=no_client`);
  }

  const contact = await loadContactRecipient(project.contact_id);
  if (!contact) {
    redirect(`/projects/${projectId}?email=error&reason=no_client`);
  }

  const subject = str(formData, "subject");
  const body = str(formData, "body");

  if (!contact.email.trim()) {
    redirect(`/projects/${projectId}?email=error&reason=missing_to`);
  }
  if (!subject || !body) {
    redirect(`/projects/${projectId}?email=error&reason=missing_fields`);
  }

  const result = await deliverToContact({
    contact,
    subject,
    body,
    createdBy: viewer.sub,
    source: "project",
    projectId,
  });

  if (!result.ok) {
    redirect(`/projects/${projectId}?email=error&reason=${result.error}`);
  }

  revalidatePath("/crm");
  revalidatePath(`/crm/${contact.id}`);
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}?email=sent`);
}

/**
 * Admin Integrations test: still requires picking a client so the To
 * address always comes from a contact record email field.
 */
export async function sendTestEmail(formData: FormData) {
  const viewer = await requireViewer();

  if (!isEmailConfigured()) {
    redirect("/integrations?email=error&reason=not_configured");
  }

  const contactId = str(formData, "contact_id");
  if (!contactId) {
    redirect("/integrations?email=error&reason=missing_clients");
  }

  const contact = await loadContactRecipient(contactId);
  if (!contact) {
    redirect("/integrations?email=error&reason=missing_clients");
  }

  const subject = str(formData, "subject") || "Plotline admin test email";
  const body =
    str(formData, "body") ||
    "This is an admin test message from Plotline Integrations.";

  if (!contact.email.trim()) {
    redirect("/integrations?email=error&reason=missing_to");
  }

  const result = await deliverToContact({
    contact,
    subject,
    body,
    createdBy: viewer.sub,
    source: "integrations",
  });

  if (!result.ok) {
    redirect(`/integrations?email=error&reason=${result.error}`);
  }

  console.info("[email] admin test send ok, message id:", result.messageId);
  revalidatePath("/integrations");
  revalidatePath(`/crm/${contact.id}`);
  redirect("/integrations?email=sent");
}
