import {
  Body,
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  SetMetadata,
  ParseIntPipe,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  StreamableFile,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  Database,
  User,
  Current,
  one,
  staff,
  permit,
  id,
  title,
  body,
  parse,
} from "../core";
import type { Article } from "@desk/contracts";
const publish = (u: User) =>
  u.role === "admin" ||
  (u.role === "agent" &&
    u.permissions?.some((k) => k === "publish" || k === "kb_publish"));
const edit = (u: User) =>
  publish(u) || (u.role === "agent" && u.permissions?.includes("kb_edit"));
const image = z.object({
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  data: z.base64().max(2796204),
});
const draft = z
  .object({
    id: id.optional(),
    title,
    category: title,
    body: body.transform((s) => s.replace(/<\/?[a-z][^>]*>/gi, "")),
    state: z
      .enum(["draft", "review", "published", "archived"])
      .default("published"),
    visibility: z
      .enum(["public", "customers", "staff", "company", "team"])
      .default("customers"),
    tags: z.array(title).max(25).default([]),
    portal: id.default(1),
    section: id.nullish(),
    company: id.nullish(),
    team: id.nullish(),
    collection: id.nullish(),
    slug: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,119}$/)
      .optional(),
    description: z.string().max(300).optional(),
    meta_title: title.optional(),
    video: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
    image: image.optional(),
  })
  .refine(
    (a) =>
      a.body.trim() &&
      (a.visibility !== "team" || a.team) &&
      (a.visibility !== "company" || a.company),
  );
const publicRoute = SetMetadata("public", true);
const projection = `a.id,a.category,a.title,a.body,a.tags,a.slug,a.meta_title,a.description,a.video,a.portal,a.section,a.collection,
 exists(select from article_images i where i.article=a.id) image`;
const published = `a.state='published' and (
 ($2='customer' and (p.company is null or p.company=(select company from users where id=$1)) and
 (a.visibility in ('public','customers') or (a.visibility='company' and a.company=(select company from users where id=$1))))
 or ($2<>'customer' and visible_company($1,p.company) and visible_company($1,a.company) and (a.visibility<>'team' or $2='admin' or exists(select from members where person=$1 and team=a.team))))`;
const source = " from articles a join portals p on p.id=a.portal ";
const visible =
  "a.state='published' and a.visibility='public' and p.company is null";
const suggestion = z.object({
  category: title,
  q: z.string().max(1000).default(""),
});
@Controller()
export class Knowledge {
  constructor(private db: Database) {}
  @Get("articles") async list(
    @Current() u: User,
    @Query("category") category?: string,
    @Query("manage") manage?: string,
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
      await this.db.query<Article>(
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
      )
    ).rows;
  }
  @Get("knowledge/reply/:id") async replyArticles(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    const { owner } = await one<{ owner: number }>(
      this.db,
      "select owner from tickets where id=$1",
      [key],
    );
    return (
      await this.db.query(
        "select " +
          projection +
          source +
          "where " +
          published +
          " order by a.id desc",
        [owner, "customer"],
      )
    ).rows;
  }
  @Post("knowledge/suggest") byText(@Current() u: User, @Body() data: unknown) {
    return this.suggest(u, data);
  }
  @Get("knowledge/suggest") async suggest(
    @Current() u: User,
    @Query() raw: unknown,
  ) {
    const f = parse(suggestion, raw);
    return (
      await this.db.query<Article>(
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
      )
    ).rows;
  }
  @Get("knowledge/catalog") async catalog(@Current() u: User) {
    const all = u.role !== "customer";
    const portals = (
      await this.db.query(
        "select id,name,color from portals where company is null or company=(select company from users where id=$1) or ($2 and visible_company($1,company)) order by name",
        [u.id, all],
      )
    ).rows;
    const sections = (
      await this.db.query(
        "select * from sections where portal=any($1) order by position,id",
        [portals.map((p) => p.id)],
      )
    ).rows;
    const rows = async (sql: string) =>
      edit(u) ? (await this.db.query(sql)).rows : [];
    return {
      portals,
      sections,
      collections: await rows("select * from collections order by name"),
      teams: await rows("select id,name from teams order by name"),
      companies: edit(u)
        ? (
            await this.db.query(
              "select id,name from companies where visible_company($1,id) order by name",
              [u.id],
            )
          ).rows
        : [],
    };
  }
  @Post("knowledge/catalog") saveCatalog(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    staff(u, true);
    const f = parse(
      z.object({
        name: title,
        kind: z.enum(["portal", "section", "collection"]),
        portal: id.default(1),
        parent: id.nullish(),
        position: z.number().int().min(0).max(9999).default(0),
        company: id.nullish(),
        color: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .default("#1c4e7a"),
      }),
      data,
    );
    if (f.kind === "portal")
      return one(
        this.db,
        "insert into portals(name,color,company) values($1,$2,$3) returning id",
        [f.name, f.color, f.company],
      );
    if (f.kind === "collection")
      return one(
        this.db,
        "insert into collections(name) values($1) returning id",
        [f.name],
      );
    return one(
      this.db,
      "insert into sections(name,portal,parent,position) select $1,$2,$3,$4 where $3::int is null or exists(select from sections where id=$3 and portal=$2) returning id",
      [f.name, f.portal, f.parent, f.position],
    );
  }
  @Post("articles") async save(@Current() u: User, @Body() data: unknown) {
    if (!edit(u)) throw new ForbiddenException();
    const a = parse(draft, data);
    if (!publish(u) && !["review", "draft"].includes(a.state))
      throw new ForbiddenException();
    try {
      return await this.db.transaction(async (db) => {
        await one(
          db,
          "select id from portals where id=$1 and visible_company($2,company) and visible_company($2,$3)",
          [a.portal, u.id, a.company],
        );
        if (a.section)
          await one(db, "select id from sections where id=$1 and portal=$2", [
            a.section,
            a.portal,
          ]);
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
          await db.query(
            "insert into article_images values($1,$2,$3) on conflict(article) do update set mime=$2,content=$3",
            [result.id, a.image.mime, b],
          );
        }
        return result;
      });
    } catch (e) {
      if (e instanceof Error && "code" in e && e.code === "23505")
        throw new ConflictException("عنوان یا نشانی تکراری است");
      throw e;
    }
  }
  @Post("knowledge/:id/decision") decide(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    if (!publish(u)) throw new ForbiddenException();
    const d = parse(z.object({ approve: z.boolean(), comment: title }), data);
    return one(
      this.db,
      "update articles set state=$2,review=$3 where id=$1 and visible_company($4,company) and exists(select from portals p where p.id=articles.portal and visible_company($4,p.company)) and state='review' returning id",
      [key, d.approve ? "published" : "draft", d.comment, u.id],
    );
  }
  @Delete("articles/:id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return one(this.db, "delete from articles where id=$1 returning id", [key]);
  }
  @Get("knowledge/:id/image") async media(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    const item = await one<{ content: Buffer; mime: string }>(
      this.db,
      "select i.content,i.mime" +
        source +
        "join article_images i on i.article=a.id where a.id=$3 and visible_company($1,p.company) and visible_company($1,a.company) and (" +
        published +
        " or $4 or a.author=$1)",
      [u.id, u.role, key, !!publish(u)],
    );
    return new StreamableFile(item.content, { type: item.mime });
  }
  @publicRoute @Get("help/image/:id") async publicImage(
    @Param("id", ParseIntPipe) key: number,
  ) {
    const item = await one<{ content: Buffer; mime: string }>(
      this.db,
      "select i.content,i.mime" +
        source +
        "join article_images i on i.article=a.id where a.id=$1 and " +
        visible,
      [key],
    );
    return new StreamableFile(item.content, { type: item.mime });
  }
  @publicRoute @Get("help") async help(
    @Query("collection") collection?: string,
    @Query("slug") slug?: string,
  ) {
    return (
      await this.db.query(
        "select " +
          projection +
          ",p.name portal_name,p.color" +
          source +
          "where " +
          visible +
          " and ($1::int is null or a.collection=$1) and ($2::text is null or a.slug=$2) order by a.id desc",
        [collection ? parse(id, Number(collection)) : null, slug || null],
      )
    ).rows;
  }
  @Post("knowledge/:id/event") async event(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() raw: unknown,
  ) {
    const e = parse(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("rating"),
          helpful: z.boolean(),
          comment: z.string().max(500).optional(),
        }),
        z.object({ kind: z.enum(["seen", "solved"]) }),
        z.object({ kind: z.literal("link"), ticket: id }),
      ]),
      raw,
    );
    await one(
      this.db,
      "select a.id" + source + "where a.id=$3 and " + published,
      [u.id, u.role, key],
    );
    if (e.kind === "rating")
      await this.db.query(
        "insert into article_feedback values($1,$2,$3,$4) on conflict(article,person) do update set helpful=$3,comment=$4",
        [key, u.id, e.helpful, e.comment],
      );
    else if (e.kind === "link") {
      permit(u, "tickets");
      await this.db.query(
        "insert into article_links select id,$1 from tickets where id=$2 on conflict do nothing",
        [key, e.ticket],
      );
    } else
      await this.db.query("insert into article_events values($1,$2,$3)", [
        key,
        u.id,
        e.kind === "solved",
      ]);
    return { ok: true };
  }
  @Get("knowledge/links/:id") async links(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return (
      await this.db.query("select article from article_links where ticket=$1", [
        key,
      ])
    ).rows.map((r) => r.article);
  }
  @Get("knowledge/metrics") async metrics(@Current() u: User) {
    permit(u, "reports");
    return (
      await this.db.query(
        `select a.id,a.title,(select count(*)::int from article_feedback where article=a.id and not helpful) negative,
 (select count(*)::int from article_feedback where article=a.id and helpful) positive,
 (select count(*)::int from article_events where article=a.id and solved) solved,
 (select count(*)::int from article_events where article=a.id and not solved) seen from articles a join portals p on p.id=a.portal where state='published' and visible_company($1,a.company) and visible_company($1,p.company) order by negative desc`,
        [u.id],
      )
    ).rows;
  }
}
