import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport/index.js";
import { isDeliveryAddress, type LibraryEmail } from "./message.ts";

export function gmailOptions(env: Readonly<Record<string, string | undefined>>): SMTPTransport.Options {
  const user = env.GMAIL_SMTP_USER?.trim() ?? "";
  if (!isDeliveryAddress(user)) throw new Error("Set GMAIL_SMTP_USER to the dedicated Gmail sender address.");

  const refreshToken = env.GMAIL_OAUTH_REFRESH_TOKEN?.trim();
  let auth: SMTPTransport.Options["auth"];
  if (refreshToken) {
    const clientId = env.GMAIL_OAUTH_CLIENT_ID?.trim();
    const clientSecret = env.GMAIL_OAUTH_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) throw new Error("Set GMAIL_OAUTH_CLIENT_ID and GMAIL_OAUTH_CLIENT_SECRET.");
    auth = { type: "OAuth2", user, clientId, clientSecret, refreshToken };
  } else {
    const pass = env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s/g, "");
    if (!pass) throw new Error("Set Gmail OAuth credentials or GMAIL_SMTP_APP_PASSWORD to start the email worker.");
    auth = { user, pass };
  }

  return {
    host: "smtp.gmail.com", port: 465, secure: true, auth,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 45_000,
    disableFileAccess: true, disableUrlAccess: true,
  };
}

export function smtpSender(options: SMTPTransport.Options, sender: string) {
  const transport = nodemailer.createTransport(options);
  const domain = sender.slice(sender.lastIndexOf("@") + 1);
  return {
    async send(email: LibraryEmail) {
      const result = await transport.sendMail({
        from: { name: "Eastern College Library", address: sender },
        to: { name: "", address: email.to },
        subject: email.subject,
        text: email.text,
        messageId: "<" + email.messageKey + "@" + domain + ">",
        envelope: { from: sender, to: [email.to] },
      });
      if (result.accepted.length !== 1) {
        throw Object.assign(new Error("SMTP did not accept the recipient."), { code: "EENVELOPE" });
      }
    },
    close() { transport.close(); },
  };
}
