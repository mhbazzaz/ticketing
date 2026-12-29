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
import { Directory } from "./directory";
import { passwordPolicy } from "./policy";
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
  async login(data: unknown, ip: string) {
    const db = this.repo.db;
    let uid: number | null = null;
    try {
      const { email, password, code } = parse(dto.credentials, data);
      const u = await this.repo.byEmail(email);
      uid = u?.id ?? null;
      const s = (await db.query("select * from security_settings")).rows[0];
      if (
        !u ||
        !u.active ||
        (u.locked && new Date(u.locked) > new Date()) ||
        (u.role !== "customer" && s.ips.length && !s.ips.includes(ip)) ||
        !(u.directory_dn
          ? s.directory &&
            (await new Directory().verify(u.directory_dn, password))
          : await compare(password, u.password)) ||
        (!u.directory_dn &&
          s.expiry &&
          Date.now() - new Date(u.password_date).getTime() >
            s.expiry * 86400000)
      )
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
      await db.query(
        "insert into audit_events(actor,event,ip) values($1,'login.success',$2)",
        [uid, ip],
      );
      return { sid, id: u.id };
    } catch (err) {
      await db.transaction(async (tx) => {
        const r = await tx.query(
          "update users set failures=case when failures+1>=attempts then 0 else failures+1 end,locked=case when failures+1>=attempts then now()+interval '15 minutes' end from security_settings where id=$1 and (locked is null or locked<=now()) returning locked",
          [uid],
        );
        await tx.query(
          "insert into audit_events(actor,event,ip) values($1,'login.failure',$2)",
          [uid, ip],
        );
        if (r.rows[0]?.locked)
          await tx.query(
            "insert into audit_events(actor,event,ip) values($1,'lockout',$2)",
            [uid, ip],
          );
      });
      throw err;
    }
  }
  logout(sid: string) {
    return this.repo.end(digest(sid));
  }
  async register(data: unknown, admin?: User) {
    if (admin) staff(admin, true);
    const { name, email, password } = parse(dto.register, data);
    await passwordPolicy(this.repo.db, password);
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
    return this.repo.people(staffOnly, u.id);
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
    await passwordPolicy(this.repo.db, password);
    if (!(await this.repo.replace(digest(token), await hash(password, 12))))
      throw new BadRequestException();
    return { updated: true };
  }
}
