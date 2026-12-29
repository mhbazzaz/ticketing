import type { Article } from "@desk/contracts";
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { eq, sql as pgSql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AbstractRepository,
  User,
  bindSql,
  id,
  one,
  parse,
  permit,
  pgCode,
  title,
} from "../core";
import { articles } from "../database/schema";
import {
  decideInput,
  draft,
  edit,
  eventInput,
  publish,
  saveCatalogInput,
  suggestion,
} from "./knowledge.dto";
const projection = `a.id,a.category,a.title,a.body,a.tags,a.slug,a.meta_title,a.description,a.video,a.portal,a.section,a.collection,
 exists(select from article_images i where i.article=a.id) image`;
const published = `a.state='published' and (
 ($2='customer' and (p.company is null or p.company=(select company from users where id=$1)) and
 (a.visibility in ('public','customers') or (a.visibility='company' and a.company=(select company from users where id=$1))))
 or ($2<>'customer' and visible_company($1,p.company) and visible_company($1,a.company) and (a.visibility<>'team' or $2='admin' or exists(select from members where person=$1 and team=a.team))))`;
const source = " from articles a join portals p on p.id=a.portal ";
const visible =
  "a.state='published' and a.visibility='public' and p.company is null";

@Injectable()
export class KnowledgeRepository extends AbstractRepository {
  async list(
    u: User,
    category: string | undefined,
    manage: string | undefined,
  ) {
    const editor = manage === "1" && edit(u);
    const columns = editor
      ? ",a.visibility,a.state,a.team,a.company,a.review,a.author"
      : "";
    const access = editor
      ? "(" + published + " or $3::boolean or a.author=$1)"
      : published;
    const args: unknown[] = [u.id, u.role];
    if (editor) args.push(!!publish(u));
    if (category) args.push(parse(title, category));
    return (
      await this.orm.execute<Article>(
        bindSql(
          "select " +
            projection +
            columns +
            source +
            "where " +
            access +
            " and visible_company($1,p.company) and visible_company($1,a.company)" +
            (category ? " and a.category=$" + args.length : "") +
            " order by a.id desc" +
            (category ? " limit 2" : ""),
          args,
        ),
      )
    ).rows;
  }
  async replyArticles(key: number) {
    const { owner } = await one<{ owner: number }>(
      this.orm,
      pgSql`select owner from tickets where id=${key}`,
    );
    return (
      await this.orm.execute(
        bindSql(
          "select " +
            projection +
            source +
            "where " +
            published +
            " order by a.id desc",
          [owner, "customer"],
        ),
      )
    ).rows;
  }
  async suggest(u: User, f: z.infer<typeof suggestion>) {
    return (
      await this.orm.execute<Article>(
        bindSql(
          `with ranked as (select ${projection},case when a.category=$3 then 3 else 0 end+
 (select count(*) from unnest($4::text[]) word where strpos(lower(a.title||' '||a.body||' '||array_to_string(a.tags,' ')),word)>0) weight
 ${source}where ${published} and a.visibility not in ('staff','team') and ($2='customer' or (p.company is null and a.visibility<>'company')))
 select * from ranked where weight>0 order by weight desc,id desc limit 5`,
          [
            u.id,
            u.role,
            f.category,
            [
              ...new Set(
                f.q
                  .toLowerCase()
                  .split(/\s+/)
                  .filter((w) => w.length > 1),
              ),
            ].slice(0, 20),
          ],
        ),
      )
    ).rows;
  }
  async catalog(u: User) {
    const all = u.role !== "customer";
    const portals = (
      await this.orm.execute(
        pgSql`select id,name,color from portals where company is null or company=(select company from users where id=${u.id}) or (${all} and visible_company(${u.id},company)) order by name`,
      )
    ).rows;
    const sections = (
      await this.orm.execute(
        pgSql`select * from sections where portal=any(${pgSql.param(portals.map((p) => p.id))}) order by position,id`,
      )
    ).rows;
    const rows = async (sql: string) =>
      edit(u) ? (await this.orm.execute(bindSql(sql))).rows : [];
    return {
      portals,
      sections,
      collections: await rows("select * from collections order by name"),
      teams: await rows("select id,name from teams order by name"),
      companies: edit(u)
        ? (
            await this.orm.execute(
              pgSql`select id,name from companies where visible_company(${u.id},id) order by name`,
            )
          ).rows
        : [],
    };
  }
  async saveCatalog(f: z.infer<typeof saveCatalogInput>) {
    if (f.kind === "portal")
      return one(
        this.orm,
        pgSql`insert into portals(name,color,company) values(${f.name},${f.color},${pgSql.param(f.company)}) returning id`,
      );
    if (f.kind === "collection")
      return one(
        this.orm,
        pgSql`insert into collections(name) values(${f.name}) returning id`,
      );
    return one(
      this.orm,
      pgSql`insert into sections(name,portal,parent,position) select ${f.name},${f.portal},${pgSql.param(f.parent)},${f.position} where ${pgSql.param(f.parent)}::int is null or exists(select from sections where id=${pgSql.param(f.parent)} and portal=${f.portal}) returning id`,
    );
  }
  async save(u: User, a: z.infer<typeof draft>) {
    try {
      return await this.transaction(async (db) => {
        await one(
          db,
          pgSql`select id from portals where id=${a.portal} and visible_company(${u.id},company) and visible_company(${u.id},${pgSql.param(a.company)})`,
        );
        if (a.section)
          await one(
            db,
            pgSql`select id from sections where id=${a.section} and portal=${a.portal}`,
          );
        const cols = [
          "title",
          "body",
          "category",
          "state",
          "visibility",
          "team",
          "company",
          "portal",
          "section",
          "collection",
          "tags",
          "video",
          "meta_title",
          "description",
          "slug",
          "author",
        ] as const;
        const args: unknown[] = cols.map((k) =>
          k === "author"
            ? u.id
            : k === "slug"
              ? a.slug || (a.id ? null : randomUUID())
              : a[k],
        );
        const slots = cols.map((_, i) => "$" + (i + 1));
        const result = await one<{ id: number }>(
          db,
          bindSql(
            a.id
              ? "update articles set " +
                  cols
                    .map(
                      (k, i) =>
                        k +
                        "=" +
                        (k === "slug"
                          ? "coalesce(" + slots[i] + ",slug)"
                          : slots[i]),
                    )
                    .join(",") +
                  ",review=null where id=$17 and visible_company($16,company) and exists(select from portals p where p.id=articles.portal and visible_company($16,p.company)) and ($18 or (author=$16 and state='draft')) returning id"
              : "insert into articles(" +
                  cols.join(",") +
                  ") values(" +
                  slots.join(",") +
                  ") returning id",
            a.id ? [...args, a.id, !!publish(u)] : args,
          ),
        );
        if (a.image) {
          const b = Buffer.from(a.image.data, "base64"),
            sig = b.subarray(0, 12).toString("hex");
          if (
            b.length > 2097152 ||
            !(a.image.mime === "image/png"
              ? sig.startsWith("89504e470d0a1a0a")
              : a.image.mime === "image/jpeg"
                ? sig.startsWith("ffd8ff")
                : sig.startsWith("52494646") && sig.endsWith("57454250"))
          )
            throw new BadRequestException();
          await db.execute(
            pgSql`insert into article_images values(${result.id},${a.image.mime},${pgSql.param(b)}) on conflict(article) do update set mime=${a.image.mime},content=${pgSql.param(b)}`,
          );
        }
        return result;
      });
    } catch (e) {
      if (pgCode(e) === "23505")
        throw new ConflictException("عنوان یا نشانی تکراری است");
      throw e;
    }
  }
  async decide(u: User, key: number, d: z.infer<typeof decideInput>) {
    return one(
      this.orm,
      pgSql`update articles set state=${d.approve ? "published" : "draft"},review=${d.comment} where id=${key} and visible_company(${u.id},company) and exists(select from portals p where p.id=articles.portal and visible_company(${u.id},p.company)) and state='review' returning id`,
    );
  }
  remove(key: number) {
    return this.required(
      this.orm
        .delete(articles)
        .where(eq(articles.id, key))
        .returning({ id: articles.id }),
    );
  }
  async media(u: User, key: number) {
    return await one<{ content: Buffer; mime: string }>(
      this.orm,
      bindSql(
        "select i.content,i.mime" +
          source +
          "join article_images i on i.article=a.id where a.id=$3 and visible_company($1,p.company) and visible_company($1,a.company) and (" +
          published +
          " or $4 or a.author=$1)",
        [u.id, u.role, key, !!publish(u)],
      ),
    );
  }
  async publicImage(key: number) {
    return await one<{ content: Buffer; mime: string }>(
      this.orm,
      bindSql(
        "select i.content,i.mime" +
          source +
          "join article_images i on i.article=a.id where a.id=$1 and " +
          visible,
        [key],
      ),
    );
  }
  async help(collection: string | undefined, slug: string | undefined) {
    return (
      await this.orm.execute(
        bindSql(
          "select " +
            projection +
            ",p.name portal_name,p.color" +
            source +
            "where " +
            visible +
            " and ($1::int is null or a.collection=$1) and ($2::text is null or a.slug=$2) order by a.id desc",
          [collection ? parse(id, Number(collection)) : null, slug || null],
        ),
      )
    ).rows;
  }
  async event(u: User, key: number, e: z.infer<typeof eventInput>) {
    await one(
      this.orm,
      bindSql("select a.id" + source + "where a.id=$3 and " + published, [
        u.id,
        u.role,
        key,
      ]),
    );
    if (e.kind === "rating")
      await this.orm.execute(
        pgSql`insert into article_feedback values(${key},${u.id},${e.helpful},${pgSql.param(e.comment)}) on conflict(article,person) do update set helpful=${e.helpful},comment=${pgSql.param(e.comment)}`,
      );
    else if (e.kind === "link") {
      permit(u, "tickets");
      await this.orm.execute(
        pgSql`insert into article_links select id,${key} from tickets where id=${e.ticket} on conflict do nothing`,
      );
    } else
      await this.orm.execute(
        pgSql`insert into article_events values(${key},${u.id},${e.kind === "solved"})`,
      );
    return { ok: true };
  }
  async links(key: number) {
    return (
      await this.orm.execute(
        pgSql`select article from article_links where ticket=${key}`,
      )
    ).rows.map((r) => r.article);
  }
  async metrics(u: User) {
    return (
      await this.orm
        .execute(pgSql`select a.id,a.title,(select count(*)::int from article_feedback where article=a.id and not helpful) negative,
 (select count(*)::int from article_feedback where article=a.id and helpful) positive,
 (select count(*)::int from article_events where article=a.id and solved) solved,
 (select count(*)::int from article_events where article=a.id and not solved) seen from articles a join portals p on p.id=a.portal where state='published' and visible_company(${u.id},a.company) and visible_company(${u.id},p.company) order by negative desc`)
    ).rows;
  }
}
