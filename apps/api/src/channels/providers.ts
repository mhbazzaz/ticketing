import { ChannelsRepository } from "./channels.repository";
import { sign } from "./bridge";
import { Job } from "./channels.dto";
import { DeliveryStrategy } from "./delivery.strategy";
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
    private repo: ChannelsRepository,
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
    await this.repo.markPending(j, String(res.messageid));
  }
  async refresh() {
    const rows = await this.repo.pendingReceipts();
    if (!rows.length) return;
    for (const r of await this.request("status", {
      messageid: rows.map((r) => r.receipt).join(","),
    })) {
      await this.repo.delivery(
        String(r.messageid),
        r.status === 10
          ? "delivered"
          : [6, 11, 13, 14, 100].includes(r.status)
            ? "failed"
            : "pending",
      );
    }
  }
}
export class Subscription implements DeliveryStrategy {
  constructor(
    private repo: ChannelsRepository,
    private transport = fetch,
  ) {}
  async send(j: Job) {
    const data = j.payload as unknown as { endpoint?: number; issue?: number };
    const hook =
      j.kind === "issue"
        ? { url: process.env.ISSUE_URL, alias: "ISSUE" }
        : await this.repo.endpoint(data.endpoint);
    if (!hook) return;
    const secret = process.env["HOOK_" + hook.alias];
    if (
      !secret ||
      secret.length < 32 ||
      !hook.url ||
      new URL(hook.url).protocol !== "https:" ||
      !process.env.HOOK_ORIGINS?.split(",").includes(new URL(hook.url).origin)
    )
      throw Error();
    const stamp = Math.floor(Date.now() / 1000).toString(),
      payload = { id: j.id, ...j.payload };
    const res = await this.transport(hook.url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "x-time": stamp,
        "x-signature": sign(secret, stamp, payload),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw Error();
    if (j.kind === "issue") {
      const { url } = (await res.json()) as { url: string };
      if (new URL(url).protocol !== "https:") throw Error();
      await this.repo.linkIssue(data.issue, url);
    }
  }
}
