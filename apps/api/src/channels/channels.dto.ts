import { z } from "zod";
import { body, title } from "../core";
export const mail = z.object({
  autoSubmitted: z.string().trim().max(120).optional(),
  precedence: z.string().trim().max(64).optional(),
  id: title,
  from: z.email().max(254),
  subject: title,
  body,
});
export const inbound = z.object({
  From: z.string().regex(/^(whatsapp:)?\+[1-9]\d{6,14}$/),
  MessageSid: title,
  Body: body,
});
export const call = z.object({
  From: z.string().regex(/^\+[1-9]\d{6,14}$/),
  CallSid: title,
});
export type Event = {
  id: string;
  from: string;
  subject: string;
  body: string;
  category?: string;
  team?: number | null;
  files?: { name: string; data: Buffer }[];
  channel: "messenger" | "email" | "sms" | "whatsapp" | "phone";
};
export type Payload = {
  brand?: { name: string; color: string | null; logo: string | null };
  to: string;
  text: string;
  subject: string;
  ticket?: number;
  recovery?: boolean;
};
export type Job = {
  lease: string;
  id: string;
  kind: string;
  attempts: number;
  payload: Payload;
};
