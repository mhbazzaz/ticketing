import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { Throttle } from "@nestjs/throttler";
import * as oidc from "openid-client";
import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
import { Current, Database, User, staff, parse, id, one } from "../core";
import { AccountsRepository } from "./accounts.repository";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const pub = SetMetadata("public", true);
const cookie = {
  secure: true,
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/api/sso",
};
export function oidcEnabled() {
  const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, PUBLIC_URL } =
    process.env;
  return !!(
    OIDC_ISSUER?.startsWith("https://") &&
    OIDC_CLIENT_ID &&
    OIDC_CLIENT_SECRET &&
    PUBLIC_URL?.startsWith("https://")
  );
}
export class SsoProvider {
  async config() {
    if (!oidcEnabled()) throw new UnauthorizedException();
    return oidc.discovery(
      new URL(process.env.OIDC_ISSUER!),
      process.env.OIDC_CLIENT_ID!,
      process.env.OIDC_CLIENT_SECRET,
    );
  }
  async authorization(
    redirect: string,
    state: string,
    nonce: string,
    verifier: string,
  ) {
    return oidc.buildAuthorizationUrl(await this.config(), {
      response_type: "code",
      redirect_uri: redirect,
      scope: "openid",
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
    }).href;
  }
  async exchange(
    url: URL,
    challenge: { state: string; nonce: string; verifier: string },
  ) {
    const result = await oidc.authorizationCodeGrant(await this.config(), url, {
      expectedNonce: challenge.nonce,
      expectedState: challenge.state,
      pkceCodeVerifier: challenge.verifier,
      idTokenExpected: true,
    });
    return result.claims()?.sub;
  }
}
@Controller("sso")
export class Sso {
  constructor(
    private db: Database,
    private repo: AccountsRepository,
    private provider: SsoProvider,
  ) {}
  @Post("link") async link(@Current() user: User, @Body() data: unknown) {
    staff(user, true);
    const l = parse(
      z.object({
        person: id,
        subject: z.string().trim().min(1).max(500).nullable(),
      }),
      data,
    );
    if (!l.subject)
      return one(
        this.db,
        "delete from oidc_links where person=$1 returning person",
        [l.person],
      );
    if (!oidcEnabled()) throw new UnauthorizedException();
    return one(
      this.db,
      "insert into oidc_links(person,issuer,subject) select id,$1,$2 from users where id=$3 and role='agent' on conflict(person) do update set issuer=$1,subject=$2 returning person",
      [process.env.OIDC_ISSUER, l.subject, l.person],
    );
  }
  @pub
  @Throttle({ default: { ttl: 60000, limit: 12 } })
  @Get("start")
  async begin(@Res() res: Response) {
    const state = oidc.randomState(),
      nonce = oidc.randomNonce(),
      verifier = oidc.randomPKCECodeVerifier(),
      key = randomBytes(32).toString("hex");
    const url = await this.provider.authorization(
      process.env.PUBLIC_URL + "/api/sso/callback",
      state,
      nonce,
      verifier,
    );
    await this.db.query("delete from oidc_requests where expires<now()");
    await this.db.query(
      "insert into oidc_requests(digest,state,nonce,verifier) values($1,$2,$3,$4)",
      [digest(key), state, nonce, verifier],
    );
    res.cookie("desk_sso", key, { ...cookie, maxAge: 300000 });
    return res.redirect(url);
  }
  @pub @Get("callback") async finish(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.clearCookie("desk_sso", cookie);
    try {
      const challenge = (
        await this.db.query(
          "delete from oidc_requests where digest=$1 and expires>now() returning state,nonce,verifier",
          [digest(req.cookies.desk_sso || "")],
        )
      ).rows[0];
      if (!challenge) throw Error();
      const url = new URL(process.env.PUBLIC_URL + "/api/sso/callback");
      url.search = new URL(req.originalUrl, "https://localhost").search;
      const subject = await this.provider.exchange(url, challenge);
      const u = (
        await this.db.query(
          "select u.id,u.password from oidc_links l join users u on u.id=l.person cross join security_settings s where l.issuer=$1 and l.subject=$2 and u.active and u.role='agent' and u.mfa is null and (cardinality(s.ips)=0 or $3=any(s.ips))",
          [process.env.OIDC_ISSUER, subject, req.ip],
        )
      ).rows[0];
      const sid = randomBytes(32).toString("hex");
      if (
        !u ||
        !(await this.repo.start(u.id, digest(sid), u.password, null, null))
      )
        throw Error();
      await this.db.query(
        "insert into audit_events(actor,event,ip) values($1,'login.sso',$2)",
        [u.id, req.ip],
      );
      res.cookie("sid", sid, {
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "strict",
        maxAge: 43200000,
      });
      return res.redirect("/");
    } catch {
      await this.db.query(
        "insert into audit_events(event,ip) values('login.sso.failure',$1)",
        [req.ip],
      );
      throw new UnauthorizedException();
    }
  }
}
