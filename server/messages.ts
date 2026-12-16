import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import {
  MSG_CHANNELS,
  MSG_MARKETS,
  MSG_STATUSES,
  msgMessages,
  msgTemplates,
  msgThreads,
  type MsgThreadRow,
} from "../drizzle/schema";
import { router } from "./_core/trpc";
import { customerProcedure as protectedProcedure } from "./access";
import { getDb } from "./db";
import { roleFrom, type Role } from "./products";
import {
  BUILTIN_PLATFORMS,
  DEFAULT_TEMPLATES,
  fillTemplate,
  platformId,
  replyWarnings,
  type Platform,
} from "./messagesLogic";
import { getOpt, setOpt } from "./products";

/**
 * Centrum wiadomości: rozmowy z kupującymi z Amazona i eBaya w jednym miejscu.
 * Na razie wiadomości dopisuje się ręcznie (albo przez „import” – pod przyszłe połączenie z API),
 * a odpowiedź kopiuje się do Amazona/eBaya i oznacza jako wysłaną. Zmienia Biuro, pozostali mają podgląd.
 */
const EDITORS: Role[] = ["biuro"];
async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireEditor(role: Role) {
  if (!EDITORS.includes(role))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Wiadomości obsługuje Biuro – rola „${role}” ma tylko podgląd.`,
    });
}
const whoReq = z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80);
const txt = (max: number) => z.string().trim().max(max).nullable().optional();
const body = z.string().trim().min(1, "Wpisz treść").max(8000);
const channel = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{2,30}$/, "Nieznana platforma");
const status = z.enum(MSG_STATUSES);
const market = z.enum(MSG_MARKETS);

async function getThread(id: number) {
  const d = await db();
  const t = (await d.select().from(msgThreads).where(eq(msgThreads.id, id)).limit(1))[0];
  if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono rozmowy" });
  return t;
}
async function touch(id: number, patch: Partial<MsgThreadRow> = {}) {
  const d = await db();
  await d
    .update(msgThreads)
    .set({ lastMessageAt: new Date(), ...patch })
    .where(eq(msgThreads.id, id));
}
async function ensureTemplates() {
  const d = await db();
  const n = (await d.select({ n: sql<number>`count(*)` }).from(msgTemplates))[0]?.n ?? 0;
  if (!n)
    await d.insert(msgTemplates).values(DEFAULT_TEMPLATES.map((t, i) => ({ ...t, position: i })));
}

/** Liczniki do Pulpitu i paska: nowe rozmowy i odpowiedzi czekające na wysłanie. */
export async function messageCounts() {
  const d = await db();
  const rows = await d
    .select({ status: msgThreads.status, n: sql<number>`count(*)` })
    .from(msgThreads)
    .groupBy(msgThreads.status);
  const by = Object.fromEntries(rows.map(r => [r.status, Number(r.n)])) as Record<string, number>;
  const pending = Number(
    (
      await d
        .select({ n: sql<number>`count(*)` })
        .from(msgMessages)
        .where(eq(msgMessages.sendStatus, "do_wyslania"))
    )[0]?.n ?? 0
  );
  return {
    nowa: by.nowa ?? 0,
    w_toku: by.w_toku ?? 0,
    odpowiedziana: by.odpowiedziana ?? 0,
    zamknieta: by.zamknieta ?? 0,
    doWyslania: pending,
  };
}

/** Pasek platform: na każdej platformie – ile rozmów otwartych (nowe + w toku) i ile nieprzeczytanych. */
/** Platformy: wbudowane + dodane w panelu. Rynek rozmowy wynika z platformy. */
export async function listPlatforms(): Promise<Platform[]> {
  const custom = await getOpt<Platform[]>("messages.platforms", []);
  const hidden = await getOpt<string[]>("messages.hiddenPlatforms", []);
  return [
    ...BUILTIN_PLATFORMS.filter(p => !hidden.includes(p.id)),
    ...custom.map(p => ({ ...p, custom: true })),
  ];
}
async function marketOf(ch: string): Promise<"DE" | "PL"> {
  return (await listPlatforms()).find(p => p.id === ch)?.market ?? "PL";
}
async function channelsOf(m: "DE" | "PL") {
  return (await listPlatforms()).filter(p => p.market === m).map(p => p.id);
}

async function platformCounts(m: "DE" | "PL" | "all") {
  const d = await db();
  const rows = await d
    .select({
      channel: msgThreads.channel,
      status: msgThreads.status,
      unread: msgThreads.unread,
      n: sql<number>`count(*)`,
    })
    .from(msgThreads)
    .where(m === "all" ? undefined : inArray(msgThreads.channel, await channelsOf(m)))
    .groupBy(msgThreads.channel, msgThreads.status, msgThreads.unread);
  const out: Record<string, { open: number; unread: number; total: number }> = {};
  for (const ch of MSG_CHANNELS) out[ch] = { open: 0, unread: 0, total: 0 };
  for (const r of rows) {
    const o = out[r.channel] ?? (out[r.channel] = { open: 0, unread: 0, total: 0 });
    const n = Number(r.n);
    o.total += n;
    if (r.status === "nowa" || r.status === "w_toku") o.open += n;
    if (r.unread) o.unread += n;
  }
  return out;
}

const importItem = z.object({
  channel,
  marketplace: txt(20),
  externalId: z.string().trim().min(1).max(200),
  buyerName: txt(120),
  buyerId: txt(120),
  orderNumber: txt(60),
  subject: txt(300),
  product: txt(200),
  messages: z
    .array(
      z.object({
        externalId: z.string().trim().min(1).max(200),
        direction: z.enum(["in", "out"]),
        body,
        author: txt(120),
        at: z.string().datetime().optional(),
      })
    )
    .min(1)
    .max(200),
});

export const messagesRouter = router({
  list: protectedProcedure
    .input(
      z
        .object({
          status: status.or(z.literal("all")).default("all"),
          channel: channel.or(z.literal("all")).default("all"),
          market: market.or(z.literal("all")).default("all"),
          q: z.string().trim().max(100).default(""),
        })
        .optional()
    )
    .query(async ({ input }) => {
      const d = await db();
      const f = input ?? {
        status: "all" as const,
        channel: "all" as const,
        market: "all" as const,
        q: "",
      };
      const where = [];
      if (f.status !== "all") where.push(eq(msgThreads.status, f.status));
      if (f.channel !== "all") where.push(eq(msgThreads.channel, f.channel));
      if (f.market !== "all") where.push(inArray(msgThreads.channel, await channelsOf(f.market)));
      if (f.q) {
        const p = `%${f.q}%`;
        where.push(
          or(
            like(msgThreads.buyerName, p),
            like(msgThreads.orderNumber, p),
            like(msgThreads.subject, p),
            like(msgThreads.product, p)
          )!
        );
      }
      const threads = await d
        .select()
        .from(msgThreads)
        .where(where.length ? and(...where) : undefined)
        .orderBy(desc(msgThreads.lastMessageAt))
        .limit(300);
      const ids = threads.map(t => t.id);
      const msgs = ids.length
        ? await d
            .select()
            .from(msgMessages)
            .where(inArray(msgMessages.threadId, ids))
            .orderBy(asc(msgMessages.at), asc(msgMessages.id))
        : [];
      const last = new Map<number, (typeof msgs)[number]>();
      const pending = new Map<number, number>();
      for (const m of msgs) {
        if (m.direction !== "note") last.set(m.threadId, m);
        if (m.sendStatus === "do_wyslania")
          pending.set(m.threadId, (pending.get(m.threadId) ?? 0) + 1);
      }
      return {
        threads: threads.map(t => {
          const m = last.get(t.id);
          return {
            ...t,
            snippet: m ? m.body.slice(0, 140) : "",
            lastDirection: m?.direction ?? null,
            pending: pending.get(t.id) ?? 0,
          };
        }),
        counts: await messageCounts(),
        platforms: await platformCounts(f.market),
      };
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const d = await db();
      const t = await getThread(input.id);
      const messages = await d
        .select()
        .from(msgMessages)
        .where(eq(msgMessages.threadId, t.id))
        .orderBy(asc(msgMessages.at), asc(msgMessages.id));
      return { thread: t, messages };
    }),

  markRead: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), unread: z.boolean().default(false) }))
    .mutation(async ({ input }) => {
      const d = await db();
      await d.update(msgThreads).set({ unread: input.unread }).where(eq(msgThreads.id, input.id));
      return { ok: true };
    }),

  /** Ręcznie: nowa rozmowa z pierwszą wiadomością od kupującego (wklejoną z Amazona/eBaya). */
  create: protectedProcedure
    .input(
      z.object({
        channel,
        marketplace: market.nullable().optional(),
        buyerName: txt(120),
        orderNumber: txt(60),
        subject: txt(300),
        product: txt(200),
        body,
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      const [t] = await d
        .insert(msgThreads)
        .values({
          channel: input.channel,
          marketplace: await marketOf(input.channel),
          buyerName: input.buyerName || null,
          orderNumber: input.orderNumber || null,
          subject: input.subject || null,
          product: input.product || null,
          createdBy: input.who,
          status: "nowa",
          unread: false,
        })
        .returning({ id: msgThreads.id });
      await d.insert(msgMessages).values({
        threadId: t.id,
        direction: "in",
        body: input.body,
        author: input.buyerName || null,
      });
      return { id: t.id };
    }),

  addIncoming: protectedProcedure
    .input(z.object({ threadId: z.number().int().positive(), body, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const t = await getThread(input.threadId);
      const d = await db();
      await d
        .insert(msgMessages)
        .values({ threadId: t.id, direction: "in", body: input.body, author: t.buyerName });
      await touch(t.id, {
        status: t.status === "zamknieta" || t.status === "odpowiedziana" ? "nowa" : t.status,
      });
      return { ok: true };
    }),

  /** Odpowiedź – zapisuje się jako „do wysłania”. Po wysłaniu w Amazonie/eBayu: markSent. */
  reply: protectedProcedure
    .input(z.object({ threadId: z.number().int().positive(), body, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const t = await getThread(input.threadId);
      const d = await db();
      const [m] = await d
        .insert(msgMessages)
        .values({
          threadId: t.id,
          direction: "out",
          body: input.body,
          author: input.who,
          sendStatus: "do_wyslania",
        })
        .returning({ id: msgMessages.id });
      await touch(t.id, {
        status: t.status === "nowa" ? "w_toku" : t.status,
        assignedTo: t.assignedTo ?? input.who,
      });
      return { id: m.id, warnings: replyWarnings(input.body, t.channel) };
    }),

  editReply: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), body, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      const m = (
        await d.select().from(msgMessages).where(eq(msgMessages.id, input.id)).limit(1)
      )[0];
      if (!m || m.direction !== "out" || m.sendStatus === "wyslana")
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Wysłanej odpowiedzi nie można już zmienić",
        });
      await d
        .update(msgMessages)
        .set({ body: input.body, author: input.who })
        .where(eq(msgMessages.id, m.id));
      return { ok: true };
    }),

  markSent: protectedProcedure
    .input(
      z.object({ id: z.number().int().positive(), sent: z.boolean().default(true), who: whoReq })
    )
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      const m = (
        await d.select().from(msgMessages).where(eq(msgMessages.id, input.id)).limit(1)
      )[0];
      if (!m || m.direction !== "out")
        throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono odpowiedzi" });
      await d
        .update(msgMessages)
        .set(
          input.sent
            ? { sendStatus: "wyslana", sentBy: input.who, sentAt: new Date(), sendError: null }
            : { sendStatus: "do_wyslania", sentBy: null, sentAt: null }
        )
        .where(eq(msgMessages.id, m.id));
      const t = await getThread(m.threadId);
      if (input.sent)
        await touch(t.id, { status: t.status === "zamknieta" ? t.status : "odpowiedziana" });
      else await d.update(msgThreads).set({ status: "w_toku" }).where(eq(msgThreads.id, t.id));
      return { ok: true };
    }),

  removeMessage: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      const m = (
        await d.select().from(msgMessages).where(eq(msgMessages.id, input.id)).limit(1)
      )[0];
      if (!m) return { ok: true };
      if (m.direction === "out" && m.sendStatus === "wyslana")
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Wysłanej odpowiedzi nie usuwamy – zostaje w historii",
        });
      await d.delete(msgMessages).where(eq(msgMessages.id, m.id));
      return { ok: true };
    }),

  /** Notatka wewnętrzna – widzi tylko zespół, nie idzie do kupującego. */
  addNote: protectedProcedure
    .input(z.object({ threadId: z.number().int().positive(), body, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const t = await getThread(input.threadId);
      const d = await db();
      await d
        .insert(msgMessages)
        .values({ threadId: t.id, direction: "note", body: input.body, author: input.who });
      return { ok: true };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        marketplace: market.optional(),
        status: status.optional(),
        assignedTo: txt(80),
        buyerName: txt(120),
        orderNumber: txt(60),
        subject: txt(300),
        product: txt(200),
        channel: channel.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      await getThread(input.id);
      const d = await db();
      const { id, ...rest } = input;
      const patch = Object.fromEntries(
        Object.entries(rest)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, v === "" ? null : v])
      );
      if (typeof patch.channel === "string") patch.marketplace = await marketOf(patch.channel);
      if (Object.keys(patch).length)
        await d.update(msgThreads).set(patch).where(eq(msgThreads.id, id));
      return { ok: true };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      await d.delete(msgMessages).where(eq(msgMessages.threadId, input.id));
      await d.delete(msgThreads).where(eq(msgThreads.id, input.id));
      return { ok: true };
    }),

  counts: protectedProcedure.query(() => messageCounts()),

  platforms: protectedProcedure.query(() => listPlatforms()),
  /** Nowa platforma (np. Kaufland, Empik) – nazwa, rynek, kolor. */
  addPlatform: protectedProcedure
    .input(
      z.object({
        label: z.string().trim().min(2).max(30),
        market: market,
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const id = platformId(input.label);
      if (id.length < 2)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Wpisz nazwę platformy." });
      const all = await listPlatforms();
      if (all.some(p => p.id === id))
        throw new TRPCError({ code: "CONFLICT", message: `Platforma „${input.label}” już jest.` });
      const custom = await getOpt<Platform[]>("messages.platforms", []);
      await setOpt("messages.platforms", [
        ...custom,
        { id, label: input.label, market: input.market, color: input.color },
      ]);
      return { id };
    }),
  /** Usunięcie platformy z paska. Wbudowaną (np. Temu) tylko ukrywamy – da się ją przywrócić. */
  removePlatform: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      const n = Number(
        (
          await d
            .select({ n: sql<number>`count(*)` })
            .from(msgThreads)
            .where(eq(msgThreads.channel, input.id))
        )[0]?.n ?? 0
      );
      if (n)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Na tej platformie są rozmowy (${n}) – najpierw je usuń albo przenieś na inną platformę.`,
        });
      if (BUILTIN_PLATFORMS.some(p => p.id === input.id)) {
        const hidden = await getOpt<string[]>("messages.hiddenPlatforms", []);
        if (!hidden.includes(input.id))
          await setOpt("messages.hiddenPlatforms", [...hidden, input.id]);
      } else {
        const custom = await getOpt<Platform[]>("messages.platforms", []);
        await setOpt(
          "messages.platforms",
          custom.filter(p => p.id !== input.id)
        );
      }
      return { ok: true };
    }),
  /** Usunięte platformy wbudowane – do przywrócenia. */
  hiddenPlatforms: protectedProcedure.query(async () => {
    const hidden = await getOpt<string[]>("messages.hiddenPlatforms", []);
    return BUILTIN_PLATFORMS.filter(p => hidden.includes(p.id));
  }),
  restorePlatform: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const hidden = await getOpt<string[]>("messages.hiddenPlatforms", []);
      await setOpt(
        "messages.hiddenPlatforms",
        hidden.filter(h => h !== input.id)
      );
      return { ok: true };
    }),
  warnings: protectedProcedure
    .input(z.object({ body: z.string().max(8000), channel }))
    .query(({ input }) => replyWarnings(input.body, input.channel)),

  templates: protectedProcedure.query(async () => {
    await ensureTemplates();
    const d = await db();
    return d.select().from(msgTemplates).orderBy(asc(msgTemplates.position), asc(msgTemplates.id));
  }),
  fill: protectedProcedure
    .input(
      z.object({ templateId: z.number().int().positive(), threadId: z.number().int().positive() })
    )
    .query(async ({ input }) => {
      const d = await db();
      const tpl = (
        await d.select().from(msgTemplates).where(eq(msgTemplates.id, input.templateId)).limit(1)
      )[0];
      const t = await getThread(input.threadId);
      if (!tpl) throw new TRPCError({ code: "NOT_FOUND", message: "Nie ma takiego szablonu" });
      return fillTemplate(tpl.body, {
        imie: t.buyerName?.split(/\s+/)[0],
        zamowienie: t.orderNumber,
        produkt: t.product,
      });
    }),
  saveTemplate: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive().optional(),
        title: z.string().trim().min(1).max(80),
        body,
        lang: z.string().trim().min(2).max(5).default("de"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      if (input.id)
        await d
          .update(msgTemplates)
          .set({ title: input.title, body: input.body, lang: input.lang })
          .where(eq(msgTemplates.id, input.id));
      else
        await d
          .insert(msgTemplates)
          .values({ title: input.title, body: input.body, lang: input.lang, position: 999 });
      return { ok: true };
    }),
  removeTemplate: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      await d.delete(msgTemplates).where(eq(msgTemplates.id, input.id));
      return { ok: true };
    }),

  /**
   * Import rozmów z zewnątrz (pod przyszłe połączenie z API eBaya/Amazona albo inne źródło).
   * Nie dubluje: rozmowa po (kanał, externalId), wiadomość po externalId. Nowa wiadomość od kupującego otwiera rozmowę ponownie.
   */
  import: protectedProcedure
    .input(z.object({ items: z.array(importItem).min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      requireEditor(roleFrom(ctx.req));
      const d = await db();
      let threadsNew = 0,
        messagesNew = 0;
      for (const it of input.items) {
        let t = (
          await d
            .select()
            .from(msgThreads)
            .where(
              and(eq(msgThreads.channel, it.channel), eq(msgThreads.externalId, it.externalId))
            )
            .limit(1)
        )[0];
        if (!t) {
          [t] = await d
            .insert(msgThreads)
            .values({
              channel: it.channel,
              marketplace: it.marketplace || (await marketOf(it.channel)),
              externalId: it.externalId,
              buyerName: it.buyerName || null,
              buyerId: it.buyerId || null,
              orderNumber: it.orderNumber || null,
              subject: it.subject || null,
              product: it.product || null,
              createdBy: "import",
            })
            .returning();
          threadsNew++;
        }
        const known = new Set(
          (
            await d
              .select({ e: msgMessages.externalId })
              .from(msgMessages)
              .where(eq(msgMessages.threadId, t.id))
          ).map(x => x.e)
        );
        let gotIncoming = false,
          lastAt = t.lastMessageAt ?? new Date(0);
        for (const m of it.messages) {
          if (known.has(m.externalId)) continue;
          const at = m.at ? new Date(m.at) : new Date();
          await d.insert(msgMessages).values({
            threadId: t.id,
            direction: m.direction,
            body: m.body,
            author: m.author || null,
            externalId: m.externalId,
            at,
            sendStatus: m.direction === "out" ? "wyslana" : null,
            sentAt: m.direction === "out" ? at : null,
          });
          messagesNew++;
          if (m.direction === "in") gotIncoming = true;
          if (at > lastAt) lastAt = at;
        }
        if (gotIncoming)
          await d
            .update(msgThreads)
            .set({
              unread: true,
              lastMessageAt: lastAt,
              status: t.status === "w_toku" ? "w_toku" : "nowa",
            })
            .where(eq(msgThreads.id, t.id));
        else if (lastAt > (t.lastMessageAt ?? new Date(0)))
          await d.update(msgThreads).set({ lastMessageAt: lastAt }).where(eq(msgThreads.id, t.id));
      }
      return { threadsNew, messagesNew };
    }),
});
