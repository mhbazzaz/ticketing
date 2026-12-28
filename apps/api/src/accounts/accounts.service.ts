import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { randomBytes, createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { TOTP, Secret } from "otpauth";
import { z } from "zod";
import { parse, staff, User } from "../core";
import * as dto from "./accounts.dto";
import { AccountsRepository } from "./accounts.repository";
const digest = (v: string) => createHash("sha256").update(v).digest("hex");
const token = () => randomBytes(32).toString("hex");
@Injectable()
export class AccountsService {
  constructor(private repo: AccountsRepository) {}
  health() {
    return this.repo.health();
  }
  current(sid: string) {
    return this.repo.current(digest(sid));
  }
  private validate(key: string | null, code?: string) {
    if (!key || !code) throw new UnauthorizedException();
    const now = Date.now();
    const offset = new TOTP({ secret: Secret.fromBase32(key) }).validate({
      token: code,
      timestamp: now,
      window: 1,
    });
    if (offset === null) throw new UnauthorizedException();
    return Math.floor(now / 30000) + offset;
  }
  async login(data: unknown) {
    const { email, password, code } = parse(dto.credentials, data);
    const u = await this.repo.byEmail(email);
    if (!u || !(await compare(password, u.password)))
      throw new UnauthorizedException();
    const sid = token();
    if (
      !(await this.repo.start(
        u.id,
        digest(sid),
        u.password,
        u.mfa,
        u.mfa ? this.validate(u.mfa, code) : null,
      ))
    )
      throw new UnauthorizedException();
    return { sid, id: u.id };
  }
  logout(sid: string) {
    return this.repo.end(digest(sid));
  }
  async register(data: unknown, admin?: User) {
    if (admin) staff(admin, true);
    const { name, email, password } = parse(dto.register, data);
    const r = await this.repo.create(
      name,
      email,
      await hash(password, 12),
      admin ? "agent" : "customer",
    );
    if (!r) throw new ConflictException();
    return r;
  }
  people(u: User, staffOnly: boolean) {
    staff(u);
    return this.repo.people(staffOnly);
  }
  access(u: User, id: number, data: unknown) {
    staff(u, true);
    return this.repo.access(id, parse(dto.access, data).permissions);
  }
  async enroll(u: User, data: unknown) {
    const { password } = parse(z.object({ password: dto.password }), data);
    const account = await this.repo.user(u.id);
    if (account.mfa || !(await compare(password, account.password)))
      throw new BadRequestException();
    const secret = new Secret({ size: 20 }).base32;
    await this.repo.enroll(u.id, secret, account.password);
    return { secret };
  }
  async configure(u: User, data: unknown) {
    const { code } = parse(dto.otp, data);
    const a = await this.repo.user(u.id),
      key = a.mfa || a.pending;
    if (
      !key ||
      !(await this.repo.configure(u.id, key, !a.mfa, this.validate(key, code)))
    )
      throw new BadRequestException();
    return { enabled: !a.mfa };
  }
  async forgot(data: unknown) {
    const { email } = parse(z.object({ email: dto.email }), data),
      raw = token();
    await this.repo.recovery(
      email,
      digest(raw),
      (process.env.PUBLIC_URL || "http://127.0.0.1:3000") + "/#reset=" + raw,
    );
    return { accepted: true };
  }
  async reset(data: unknown) {
    const { token, password } = parse(dto.reset, data);
    if (!(await this.repo.replace(digest(token), await hash(password, 12))))
      throw new BadRequestException();
    return { updated: true };
  }
}
