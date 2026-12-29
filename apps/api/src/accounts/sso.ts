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
import { Current, User, staff, parse, id } from "../core";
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
    if (!l.subject) return this.repo.unlink(l.person);
    if (!oidcEnabled()) throw new UnauthorizedException();
    return this.repo.link(l.person, process.env.OIDC_ISSUER!, l.subject);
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
    await this.repo.rememberChallenge(digest(key), state, nonce, verifier);
    res.cookie("desk_sso", key, { ...cookie, maxAge: 300000 });
    return res.redirect(url);
  }
  @pub @Get("callback") async finish(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.clearCookie("desk_sso", cookie);
    try {
      const challenge = await this.repo.consumeChallenge(
        digest(req.cookies.desk_sso || ""),
      );
      if (!challenge) throw Error();
      const url = new URL(process.env.PUBLIC_URL + "/api/sso/callback");
      url.search = new URL(req.originalUrl, "https://localhost").search;
      const subject = await this.provider.exchange(url, challenge);
      if (!subject) throw new UnauthorizedException();
      const u = await this.repo.linkedAccount(
        process.env.OIDC_ISSUER,
        subject,
        req.ip,
      );
      const sid = randomBytes(32).toString("hex");
      if (
        !u ||
        !(await this.repo.start(u.id, digest(sid), u.password, null, null))
      )
        throw Error();
      await this.repo.audit(u.id, "login.sso", req.ip);
      res.cookie("sid", sid, {
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "strict",
        maxAge: 43200000,
      });
      return res.redirect("/");
    } catch {
      await this.repo.audit(null, "login.sso.failure", req.ip);
      throw new UnauthorizedException();
    }
  }
}
