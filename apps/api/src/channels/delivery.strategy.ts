import { createTransport } from "nodemailer";
import twilio from "twilio";
import { Job } from "./channels.dto";
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export interface DeliveryStrategy {
  send(job: Job): Promise<void>;
}
export class MailStrategy implements DeliveryStrategy {
  async send({ id, payload: p }: Job) {
    const { SMTP_URL, MAIL_FROM } = process.env;
    if (!SMTP_URL || !MAIL_FROM) throw Error("Mail unavailable");
    const transport = new URL(SMTP_URL);
    transport.searchParams.set("connectionTimeout", "10000");
    transport.searchParams.set("greetingTimeout", "10000");
    transport.searchParams.set("socketTimeout", "30000");
    await createTransport(transport.toString()).sendMail({
      from: MAIL_FROM,
      to: p.to,
      subject: p.subject,
      text: p.text,
      html: p.brand
        ? `<main dir="rtl" style="border-top:4px solid ${escape(p.brand.color || "#1c4e7a")}">${p.brand.logo ? '<img width="48" alt="" src="' + escape(p.brand.logo) + '">' : ""}<h2>${escape(p.brand.name)}</h2><p dir="auto">${escape(p.text).replaceAll("\n", "<br>")}</p></main>`
        : undefined,
      messageId: "<desk-" + id + "@" + MAIL_FROM.split("@").pop() + ">",
    });
  }
}
function client() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN)
    throw Error("Twilio unavailable");
  return twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, { timeout: 15000 });
}
export class MessagingStrategy implements DeliveryStrategy {
  async send({ kind, payload: p }: Job) {
    const from =
      kind === "sms" ? process.env.TWILIO_NUMBER : process.env.TWILIO_WHATSAPP;
    if (!from) throw Error("Sender unavailable");
    await client().messages.create({ from, to: p.to, body: p.text });
  }
}
export class VoiceStrategy implements DeliveryStrategy {
  async send({ payload: p }: Job) {
    const { TWILIO_NUMBER, DESK_PHONE } = process.env;
    if (!TWILIO_NUMBER || !DESK_PHONE) throw Error("Voice unavailable");
    const response = new twilio.twiml.VoiceResponse();
    response.dial(DESK_PHONE);
    await client().calls.create({
      from: TWILIO_NUMBER,
      to: p.to,
      twiml: response.toString(),
    });
  }
}
