import { Injectable, UnauthorizedException } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import twilio from "twilio";
import { User, staff, permit, parse } from "../core";
import { Tickets } from "../tickets/tickets.service";
import { ChannelsRepository } from "./channels.repository";
import * as dto from "./channels.dto";
@Injectable()
export class ChannelsService {
  constructor(
    private repo: ChannelsRepository,
    private tickets: Tickets,
  ) {}
  receive(e: dto.Event) {
    return this.repo.receive(
      e,
      (db, id) =>
        this.tickets.insert(
          db,
          id,
          id,
          {
            channel: "portal",
            subject: e.subject,
            category: e.category ?? "سایر",
            priority: "normal",
            body: e.body,
            answer: e.from,
          },
          e.channel,
        ),
      (db, owner, id) => this.tickets.follow(db, owner, id, e.body),
    );
  }
  email(auth: string, data: unknown) {
    const secret = process.env.INBOUND_EMAIL_TOKEN;
    const actual = Buffer.from(auth || ""),
      expected = Buffer.from("Bearer " + secret);
    if (
      !secret ||
      secret.length < 32 ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      throw new UnauthorizedException();
    return this.mail(data);
  }
  mail(
    data: unknown,
    settings: Partial<Pick<dto.Event, "category" | "team" | "files">> = {},
  ) {
    const mail = parse(dto.mail, data);
    if (
      (mail.autoSubmitted && mail.autoSubmitted.toLowerCase() !== "no") ||
      /^(bulk|junk|list)$/i.test(mail.precedence || "") ||
      /^(mailer-daemon|postmaster)@/i.test(mail.from) ||
      mail.from.toLowerCase() === process.env.MAIL_FROM?.toLowerCase()
    )
      return { ignored: true };
    return this.receive({ ...mail, ...settings, channel: "email" });
  }
  async twilio(
    route: "voice" | "messages",
    signature: string,
    data: Record<string, string>,
  ) {
    const { TWILIO_AUTH_TOKEN, PUBLIC_URL } = process.env;
    if (
      !TWILIO_AUTH_TOKEN ||
      !signature ||
      !PUBLIC_URL ||
      !twilio.validateRequest(
        TWILIO_AUTH_TOKEN,
        signature,
        PUBLIC_URL + "/api/hooks/" + route,
        data,
      )
    )
      throw new UnauthorizedException();
    if (route === "voice") {
      const c = parse(dto.call, data);
      const { ticket } = await this.receive({
        channel: "phone",
        id: c.CallSid,
        from: c.From,
        body: c.From,
        subject: "تماس ورودی",
      });
      await this.repo.db.query(
        "insert into calls(external_id,direction,caller,recipient,ticket) values($1,'inbound',$2,$3,$4) on conflict do nothing",
        ["twilio:" + c.CallSid, c.From, data.To ?? "", ticket],
      );
      const response = new twilio.twiml.VoiceResponse();
      if (process.env.DESK_PHONE) response.dial(process.env.DESK_PHONE);
      else response.hangup();
      return response.toString();
    }
    const m = parse(dto.inbound, data);
    await this.receive({
      channel: m.From.startsWith("whatsapp:") ? "whatsapp" : "sms",
      id: m.MessageSid,
      from: m.From,
      body: m.Body,
      subject: "پیام ورودی",
    });
    return "<Response/>";
  }
  callback(u: User, id: number) {
    permit(u, "tickets");
    return this.repo.callback(id);
  }
  jobs(u: User) {
    staff(u, true);
    return this.repo.jobs();
  }
  retry(u: User, id: number) {
    staff(u, true);
    return this.repo.retry(id);
  }
}
