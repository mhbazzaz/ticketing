import { sign } from "./bridge";
import { Job } from "./channels.dto";
import { DeliveryStrategy } from "./delivery.strategy";
import { Database } from "../core";
export class HttpBridge implements DeliveryStrategy {
  constructor(private transport = fetch) {}
  async send(job: Job) {
    const key = job.kind.toUpperCase();
    const url = process.env[key + "_URL"],
      secret = process.env[key + "_SECRET"];
    if (
      !url ||
      !secret ||
      secret.length < 32 ||
      new URL(url).protocol !== "https:"
    )
      throw Error();
    const stamp = Math.floor(Date.now() / 1000).toString(),
      data = { id: job.id, ...job.payload };
    const res = await this.transport(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "x-time": stamp,
        "x-signature": sign(secret, stamp, data),
      },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw Error();
  }
}
export class Kavenegar implements DeliveryStrategy {
  constructor(
    private db: Database,
    private transport = fetch,
  ) {}
  async request(method: string, params: Record<string, string>) {
    const key = process.env.KAVENEGAR_KEY;
    if (!key) throw Error();
    const r = await this.transport(
      "https://api.kavenegar.com/v1/" +
        encodeURIComponent(key) +
        "/sms/" +
        method +
        ".json",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        body: new URLSearchParams(params),
      },
    );
    if (!r.ok) throw Error();
    const data = (await r.json()) as {
      return: { status: number };
      entries: Array<{ messageid: number; status: number }>;
    };
    if (data.return.status !== 200 || !data.entries?.length) throw Error();
    return data.entries;
  }
  async send(j: Job) {
    const [res] = await this.request("send", {
      receptor: j.payload.to,
      message: j.payload.text,
      sender: process.env.KAVENEGAR_SENDER || "",
    });
    await this.db.query(
      "update outbox set receipt=$1,delivery='pending' where id=$2 and lease=$3",
      [String(res.messageid), j.id, j.lease],
    );
  }
  async refresh() {
    const rows = (
      await this.db.query(
        "select receipt from outbox where delivery='pending' and sent>now()-interval '48 hours' order by sent limit 100",
      )
    ).rows;
    if (!rows.length) return;
    for (const r of await this.request("status", {
      messageid: rows.map((r) => r.receipt).join(","),
    })) {
      await this.db.query("update outbox set delivery=$1 where receipt=$2", [
        r.status === 10
          ? "delivered"
          : [6, 11, 13, 14, 100].includes(r.status)
            ? "failed"
            : "pending",
        String(r.messageid),
      ]);
    }
  }
}
