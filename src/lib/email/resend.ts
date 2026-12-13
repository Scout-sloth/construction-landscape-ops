import { Resend } from "resend";
import type { EmailProvider, SendEmailInput, SendEmailResult } from "./types";

function requireEnv(name: "RESEND_API_KEY" | "RESEND_FROM"): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

export function createResendProvider(): EmailProvider {
  return {
    async sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
      const apiKey = requireEnv("RESEND_API_KEY");
      const from = requireEnv("RESEND_FROM");
      const resend = new Resend(apiKey);

      const to = Array.isArray(input.to) ? input.to : [input.to];
      if (to.length === 0 || to.some((addr) => !addr.trim())) {
        throw new Error("At least one recipient email is required");
      }
      if (!input.subject.trim()) {
        throw new Error("Email subject is required");
      }

      const html = input.html?.trim();
      const text = input.text?.trim();
      if (!html && !text) {
        throw new Error("Email body (html or text) is required");
      }

      const base = {
        from,
        to,
        subject: input.subject,
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
      };

      const { data, error } = await resend.emails.send(
        html
          ? { ...base, html, ...(text ? { text } : {}) }
          : { ...base, text: text as string },
      );

      if (error) {
        // Never log API keys; Resend error messages are safe to surface.
        throw new Error(error.message || "Resend send failed");
      }
      if (!data?.id) {
        throw new Error("Resend did not return a message id");
      }

      return { id: data.id };
    },
  };
}

export function isResendConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM?.trim(),
  );
}
