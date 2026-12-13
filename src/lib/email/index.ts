import { createResendProvider, isResendConfigured } from "./resend";
import type { EmailProvider, SendEmailInput, SendEmailResult } from "./types";

export type { EmailProvider, SendEmailInput, SendEmailResult };
export { isResendConfigured as isEmailConfigured };

/**
 * Active provider. Swap here (or via EMAIL_PROVIDER later) without
 * changing CRM / Integrations call sites.
 */
export function getEmailProvider(): EmailProvider {
  return createResendProvider();
}

export async function sendEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  return getEmailProvider().sendEmail(input);
}
