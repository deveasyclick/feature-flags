import { logger } from "../../shared/logger.js";
import type {
  EmailSendResult,
  EmailTransport,
} from "../../shared/types/email.js";
import type { EmailRenderer } from "./email.renderer.js";
import type {
  EmailTemplateId,
  EmailTemplateVariables,
} from "./email.templates.js";
import type { TemplatedEmail } from "./email.types.js";

export class EmailService {
  constructor(
    private readonly transport: EmailTransport,
    private readonly renderer: EmailRenderer,
  ) {}

  async send<Id extends EmailTemplateId>(
    message: TemplatedEmail<Id, EmailTemplateVariables<Id>>,
  ): Promise<EmailSendResult> {
    try {
      const rendered = await this.renderer.render(
        message.template,
        message.variables,
      );

      const receipt = await this.transport.send({
        to: message.to,
        toName: message.toName,
        ...rendered,
      });

      logger.info(
        {
          to: message.to,
          subject: rendered.subject,
          message_id: receipt.messageId,
        },
        "email sent",
      );

      return { status: "sent", messageId: receipt.messageId };
    } catch (error) {
      logger.error(
        { err: error, to: message.to },
        "email delivery failed",
      );

      return { status: "failed", error };
    }
  }
}
