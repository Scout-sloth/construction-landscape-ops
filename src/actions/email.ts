"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { envSql } from "@/lib/repo";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function textToHtml(text: string): string {
  return `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`;
}

export async function sendContactEmail(formData: FormData) {
  const viewer = await requireViewer();
  const contactId = str(formData, "contact_id");
  if (!contactId) throw new Error("Contact is required");

  if (!isEmailConfigured()) {
    redirect(`/crm/${contactId}?email=error&reason=not_configured`);
  }

  const contacts = await envSql<{
    id: string;
    name: string;
    email: string;
  }>((t) => ({
    text: `select id, name, email from ${t.contacts} where id = $1`,
    params: [contactId],
  }));
  const contact = contacts[0];
  if (!contact) throw new Error("Contact not found in this environment");

  const to = str(formData, "to") || contact.email;
  const subject = str(formData, "subject");
  const body = str(formData, "body");

  if (!to) {
    redirect(`/crm/${contactId}?email=error&reason=missing_to`);
  }
  if (!subject || !body) {
    redirect(`/crm/${contactId}?email=error&reason=missing_fields`);
  }

  let messageId: string | null = null;
  let sendError: string | null = null;
  try {
    const result = await sendEmail({
      to,
      subject,
      text: body,
      html: textToHtml(body),
    });
    messageId = result.id;
  } catch (err) {
    sendError = err instanceof Error ? err.message : "send_failed";
    // Never log API keys; provider messages only.
    console.error("[email] contact send failed:", sendError);
  }

  if (!messageId) {
    redirect(`/crm/${contactId}?email=error&reason=send_failed`);
  }

  await envSql((t) => ({
    text: `insert into ${t.contact_interactions}
      (id, contact_id, type, occurred_at, summary, created_by)
     values ($1,$2,'email',$3,$4,$5)`,
    params: [
      newId(),
      contactId,
      new Date().toISOString(),
      `Sent email to ${to}: ${subject} (id ${messageId})`,
      viewer.sub,
    ],
  }));

  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
  redirect(`/crm/${contactId}?email=sent`);
}

export async function sendTestEmail(formData: FormData) {
  await requireViewer();

  if (!isEmailConfigured()) {
    redirect("/integrations?email=error&reason=not_configured");
  }

  const to = str(formData, "to");
  const subject = str(formData, "subject") || "Plotline test email";
  const body =
    str(formData, "body") ||
    "This is a test message from Plotline Integrations.";

  if (!to) {
    redirect("/integrations?email=error&reason=missing_to");
  }

  let messageId: string | null = null;
  let sendError: string | null = null;
  try {
    const result = await sendEmail({
      to,
      subject,
      text: body,
      html: textToHtml(body),
    });
    messageId = result.id;
  } catch (err) {
    sendError = err instanceof Error ? err.message : "send_failed";
    console.error("[email] test send failed:", sendError);
  }

  if (!messageId) {
    redirect("/integrations?email=error&reason=send_failed");
  }

  console.info("[email] test send ok, message id:", messageId);
  revalidatePath("/integrations");
  redirect("/integrations?email=sent");
}
