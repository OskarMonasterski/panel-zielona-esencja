import { canSeeCustomerData } from "./access";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import {
  alerts,
  bugReports,
  orderEvents,
  orderLines,
  orders,
  productChanges,
  productReminders,
  products,
  msgThreads,
  rawMaterials,
  salesHistory,
  salesMonthly,
  shipmentItems,
  shipments,
  todos,
} from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { roleFrom, type Role } from "./products";
import { computeOrders, orderSummaryFor } from "./orders";
import { listBatches } from "./batches";
import { checksOverview } from "./expiryChecks";
import { needsReminder } from "./expiryChecksLogic";
import { messageCounts } from "./messages";
import { describeError, logError } from "./errorLog";

async function db() {
  const d = await getDb();
  if (!d) throw new Error("Baza danych jest niedostępna");
  return d;
}
function requireRole(role: Role, allowed: Role[], what: string) {
  if (!allowed.includes(role))
    throw new TRPCError({ code: "FORBIDDEN", message: `Rola „${role}” nie może: ${what}.` });
}
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const name = z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80);

/** Przypomnienia, których termin minął – trafiają do dzwonka (i dymka Windows) jeden raz. */
export async function checkReminders() {
  const d = await getDb();
  if (!d) return 0;
  const due = await d
    .select()
    .from(productReminders)
    .where(
      and(
        isNull(productReminders.doneAt),
        isNull(productReminders.notifiedAt),
        lte(productReminders.dueDate, today())
      )
    );
  for (const r of due) {
    const p = (await d.select().from(products).where(eq(products.id, r.productId)).limit(1))[0];
    await d
      .insert(alerts)
      .values({
        dedupeKey: `reminder-${r.id}`,
        kind: "reminder",
        severity: "medium",
        title: `Przypomnienie: ${p?.namePl || p?.ean || "produkt"}`,
        body: `${r.note || "Sprawdź ten produkt."}${p?.orderBlocked ? ` · teraz: Nie zamawiamy${p.orderBlockReason ? ` (${p.orderBlockReason})` : ""}` : ""}${r.createdBy ? ` · ustawił(a) ${r.createdBy}` : ""}`,
        ean: p?.ean ?? null,
        day: today(),
      })
      .onConflictDoNothing();
    await d
      .update(productReminders)
      .set({ notifiedAt: new Date() })
      .where(eq(productReminders.id, r.id));
  }
  return due.length;
}
export function startReminderScheduler() {
  const run = () => {
    checkReminders().catch(e => {
      console.warn("[Przypomnienia]", e);
      void logError("zadanie", `Przypomnienia: ${describeError(e).message}`, {
        detail: describeError(e).detail,
      });
    });
  };
  setTimeout(run, 15_000);
  setInterval(run, 15 * 60_000);
}

export const remindersRouter = router({
  forProduct: protectedProcedure
    .input(z.object({ productId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const d = await db();
      return d
        .select()
        .from(productReminders)
        .where(eq(productReminders.productId, input.productId))
        .orderBy(asc(productReminders.dueDate));
    }),
  add: protectedProcedure
    .input(
      z.object({
        productId: z.number().int().positive(),
        dueDate: dateStr,
        note: z.string().trim().max(300).optional().nullable(),
        who: name,
      })
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "ustawiać przypomnień");
      const d = await db();
      await d
        .insert(productReminders)
        .values({
          productId: input.productId,
          dueDate: input.dueDate,
          note: input.note || null,
          createdBy: input.who,
        });
      await d
        .insert(productChanges)
        .values({
          entity: "product",
          entityId: input.productId,
          field: "przypomnienie",
          newValue: `${input.dueDate}${input.note ? ` – ${input.note}` : ""}`,
          who: input.who,
        });
      if (input.dueDate <= today()) await checkReminders();
      return { ok: true };
    }),
  done: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), done: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "zamykać przypomnień");
      const d = await db();
      await d
        .update(productReminders)
        .set({ doneAt: input.done ? new Date() : null })
        .where(eq(productReminders.id, input.id));
      return { ok: true };
    }),
  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      requireRole(roleFrom(ctx.req), ["biuro"], "usuwać przypomnień");
      const d = await db();
      await d.delete(productReminders).where(eq(productReminders.id, input.id));
      return { ok: true };
    }),
});

/** Prywatne zadania – przypisane do imienia z „Podpisujesz się jako” (później do konta). */
export const todosRouter = router({
  list: protectedProcedure
    .input(z.object({ owner: z.string().max(80) }))
    .query(async ({ input }) => {
      if (!input.owner.trim()) return [];
      const d = await db();
      const rows = await d
        .select()
        .from(todos)
        .where(eq(todos.owner, input.owner.trim()))
        .orderBy(asc(todos.createdAt));
      return rows.sort(
        (a, b) =>
          Number(!!a.doneAt) - Number(!!b.doneAt) ||
          (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")
      );
    }),
  add: protectedProcedure
    .input(
      z.object({
        owner: name,
        text: z.string().trim().min(1, "Wpisz zadanie").max(300),
        dueDate: dateStr.optional().nullable(),
      })
    )
    .mutation(async ({ input }) => {
      const d = await db();
      await d
        .insert(todos)
        .values({ owner: input.owner, text: input.text, dueDate: input.dueDate || null });
      return { ok: true };
    }),
  toggle: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), owner: name, done: z.boolean() }))
    .mutation(async ({ input }) => {
      const d = await db();
      await d
        .update(todos)
        .set({ doneAt: input.done ? new Date() : null })
        .where(and(eq(todos.id, input.id), eq(todos.owner, input.owner)));
      return { ok: true };
    }),
  remove: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), owner: name }))
    .mutation(async ({ input }) => {
      const d = await db();
      await d.delete(todos).where(and(eq(todos.id, input.id), eq(todos.owner, input.owner)));
      return { ok: true };
    }),
  clearDone: protectedProcedure.input(z.object({ owner: name })).mutation(async ({ input }) => {
    const d = await db();
    const done = (await d.select().from(todos).where(eq(todos.owner, input.owner))).filter(
      t => t.doneAt
    );
    for (const t of done) await d.delete(todos).where(eq(todos.id, t.id));
    return { removed: done.length };
  }),
});

/** Zgłoszenia błędów – zapisywane w panelu; wysyłka na Slacka (#strona_poprawki) po dodaniu webhooka. */
export const bugsRouter = router({
  list: protectedProcedure.query(async () => {
    const d = await db();
    return d.select().from(bugReports).orderBy(desc(bugReports.createdAt)).limit(100);
  }),
  create: protectedProcedure
    .input(
      z.object({
        text: z.string().trim().min(5, "Opisz krótko, co nie działa").max(3000),
        page: z.string().max(300).optional().nullable(),
        who: z.string().trim().max(80).optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const d = await db();
      await d
        .insert(bugReports)
        .values({
          text: input.text,
          page: input.page || null,
          who: input.who || null,
          role: roleFrom(ctx.req),
        });
      return { ok: true };
    }),
  setStatus: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), status: z.enum(["nowe", "zrobione"]) }))
    .mutation(async ({ input }) => {
      const d = await db();
      await d.update(bugReports).set({ status: input.status }).where(eq(bugReports.id, input.id));
      return { ok: true };
    }),
});

/** Dane do nowych widżetów pulpitu – jedno zapytanie. */
export const dashboardExtraRouter = router({
  get: protectedProcedure.query(async ({ ctx: trpcCtx }) => {
    const d = await db();
    const ctx = await computeOrders();
    const summaries = ctx.allOrders.filter(o => !o.archivedAt).map(o => orderSummaryFor(o, ctx));
    const open = summaries.filter(o => o.stage !== "wyslane");
    const t = today(),
      tomorrow = addDays(t, 1);
    const sentLines = summaries
      .filter(o => o.status === "wyslane")
      .flatMap(o => o.lines.map(l => ({ ...l, orderTitle: o.title })));

    const deadlines = sentLines
      .filter(
        l =>
          l.plannedDate &&
          l.plannedDate <= tomorrow &&
          ["do_produkcji", "w_produkcji"].includes(l.stage)
      )
      .map(l => ({
        lineId: l.id,
        orderId: l.orderId,
        orderTitle: l.orderTitle,
        name: l.product?.namePl || l.product?.ean || "?",
        plannedDate: l.plannedDate!,
        produced: l.producedQty,
        total: l.total,
        when: l.plannedDate! < t ? "po terminie" : l.plannedDate === t ? "dziś" : "jutro",
      }))
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));

    // Surowiec brakujący na otwarte zamówienia
    const need = new Map<
      number,
      { name: string; stockKg: number | null; needKg: number; reported: boolean }
    >();
    for (const o of open)
      for (const l of o.lines) {
        if (!l.raw || l.alloc?.needKg == null || !l.alloc.remaining) continue;
        const e = need.get(l.raw.id) ?? {
          name: l.raw.name,
          stockKg: l.raw.stockKg,
          needKg: 0,
          reported: false,
        };
        e.needKg += l.alloc.needKg;
        if (l.problemReason) e.reported = true;
        need.set(l.raw.id, e);
      }
    const rawShortage = Array.from(need.values())
      .map(e => ({
        ...e,
        needKg: Math.round(e.needKg * 10) / 10,
        missingKg:
          e.stockKg == null ? null : Math.max(0, Math.round((e.needKg - e.stockKg) * 10) / 10),
      }))
      .filter(e => e.reported || e.missingKg == null || e.missingKg > 0)
      .sort(
        (a, b) =>
          Number(b.reported) - Number(a.reported) || (b.missingKg ?? -1) - (a.missingKg ?? -1)
      )
      .slice(0, 8);

    const raws = await d.select().from(rawMaterials);
    const supplyIssues = raws
      .filter(r => r.supplyStatus)
      .map(r => ({
        id: r.id,
        name: r.name,
        supplyStatus: r.supplyStatus,
        supplyNote: r.supplyNote,
        supplyEta: r.supplyEta,
      }));

    const openShip = await d.select().from(shipments).where(isNull(shipments.shippedAt));
    const shipProds = await d.select({ id: products.id, namePl: products.namePl }).from(products);
    const shipItems = openShip.length
      ? (
          await d
            .select()
            .from(shipmentItems)
            .where(
              inArray(
                shipmentItems.shipmentId,
                openShip.map(x => x.id)
              )
            )
        ).filter(i => !i.mmDone)
      : [];
    const mmPending = shipItems.map(i => ({
      shipmentId: i.shipmentId,
      title: openShip.find(x => x.id === i.shipmentId)!.title,
      name: shipProds.find(p => p.id === i.productId)?.namePl || "?",
      cartons: i.cartons,
    }));
    const noWaybills = summaries
      .filter(
        o =>
          o.status === "wyslane" &&
          o.lines.some(l => ["spakowane", "wyslane"].includes(l.stage)) &&
          (!o.waybills.fba || !o.waybills.dhl)
      )
      .map(o => ({
        orderId: o.id,
        title: o.title,
        missing: [!o.waybills.fba && "FBA", !o.waybills.dhl && "DHL"].filter(Boolean) as string[],
      }));
    const problems = sentLines
      .filter(l => l.problemReason)
      .map(l => ({
        orderId: l.orderId,
        orderTitle: l.orderTitle,
        name: l.product?.namePl || "?",
        ean: l.product?.ean ?? "",
        rawName: l.raw?.name ?? null,
        reason: l.problemReason!,
        qty: l.problemQty,
        by: l.problemBy,
        at: l.problemAt,
      }));

    const allProducts = await d.select().from(products);
    const prodById = new Map(allProducts.map(p => [p.id, p]));
    const blocked = allProducts
      .filter(p => p.status === "active" && p.orderBlocked)
      .map(p => ({ id: p.id, name: p.namePl || p.ean, reason: p.orderBlockReason }));
    const rem = await d
      .select()
      .from(productReminders)
      .where(and(isNull(productReminders.doneAt), lte(productReminders.dueDate, addDays(t, 7))))
      .orderBy(asc(productReminders.dueDate));
    const reminders = rem.map(r => ({
      id: r.id,
      productId: r.productId,
      name: prodById.get(r.productId)?.namePl || "?",
      dueDate: r.dueDate,
      note: r.note,
      overdue: r.dueDate <= t,
    }));

    const [pc, oe] = await Promise.all([
      d.select().from(productChanges).orderBy(desc(productChanges.at)).limit(15),
      d.select().from(orderEvents).orderBy(desc(orderEvents.at)).limit(15),
    ]);
    const orderTitle = new Map(ctx.allOrders.map(o => [o.id, o.title]));
    const recent = [
      ...pc.map(c => ({
        at: c.at,
        who: c.who,
        what: `${prodById.get(c.entityId)?.namePl ?? (c.entity === "raw" ? "surowiec" : "produkt")}: ${c.field}${c.newValue ? ` → ${c.newValue}` : ""}`,
        link:
          c.entity === "product"
            ? `/produkty?q=${encodeURIComponent(prodById.get(c.entityId)?.ean ?? "")}`
            : "/produkty?tab=surowce",
      })),
      ...oe.map(e => ({
        at: e.at,
        who: e.who,
        what: `${orderTitle.get(e.orderId) ?? "zamówienie"}: ${e.kind}${e.note ? ` (${e.note})` : ""}`,
        link: `/zamowienia/${e.orderId}`,
      })),
    ]
      .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))
      .slice(0, 15);

    const latestDay = (
      await d
        .select({ day: salesHistory.day })
        .from(salesHistory)
        .orderBy(desc(salesHistory.day))
        .limit(1)
    )[0]?.day;
    const zeroFba = latestDay
      ? (await d.select().from(salesHistory).where(eq(salesHistory.day, latestDay)))
          .filter(r => r.availFba === 0 && r.salesFba30 > 0)
          .sort((a, b) => b.salesFba30 - a.salesFba30)
          .slice(0, 10)
          .map(r => ({
            ean: r.ean,
            name: r.namePl,
            catFba: r.catFba,
            salesFba30: r.salesFba30,
            inboundFba: r.inboundFba,
          }))
      : [];

    const monthly = await d.select().from(salesMonthly);
    const byMonth = new Map<string, { fba: number; fbm: number }>();
    for (const m of monthly) {
      const e = byMonth.get(m.month) ?? { fba: 0, fbm: 0 };
      e.fba += m.fba;
      e.fbm += m.fbm;
      byMonth.set(m.month, e);
    }
    const months = Array.from(byMonth.keys())
      .sort()
      .slice(-6)
      .map(m => {
        const [y, mm] = m.split("-");
        const ly = byMonth.get(`${Number(y) - 1}-${mm}`);
        return { month: m, ...byMonth.get(m)!, lastYear: ly ? ly.fba + ly.fbm : null };
      });

    // Terminy ważności: co po terminie i co kończy się w 30 dni + postęp kontroli miesięcznej
    const bl = await listBatches();
    const ov = await checksOverview();
    const expiry = {
      summary: bl.summary,
      control: bl.control,
      checks: {
        open: ov.open
          ? {
              id: ov.open.id,
              title: ov.open.title,
              checked: ov.open.summary.checked,
              total: ov.open.summary.total,
              createdBy: ov.open.createdBy,
            }
          : null,
        lastDone: ov.lastDone
          ? {
              id: ov.lastDone.id,
              title: ov.lastDone.title,
              finishedAt: ov.lastDone.finishedAt,
              finishedBy: ov.lastDone.finishedBy,
              summary: ov.lastDone.summary,
            }
          : null,
        reminder: needsReminder(ov.dayOfMonth, !!ov.doneThisMonth),
        month: ov.month,
      },
      outside: bl.batches.filter(b => !b.inCatalog).length,
      withNotes: bl.batches
        .filter(b => b.note)
        .slice(0, 10)
        .map(b => ({
          id: b.id,
          name: b.name,
          expDate: b.expDate,
          days: b.days,
          status: b.status,
          note: b.note,
        })),
      soon: bl.batches
        .filter(b => b.days <= 30)
        .slice(0, 8)
        .map(b => ({
          id: b.id,
          name: b.name,
          expDate: b.expDate,
          qty: b.qty,
          note: b.note,
          days: b.days,
          status: b.status,
        })),
    };

    // Centrum wiadomości: nowe rozmowy i odpowiedzi czekające na wysłanie
    const customer = canSeeCustomerData(roleFrom(trpcCtx.req));
    const mc = customer ? await messageCounts() : { nowa: 0, w_toku: 0, odpowiedziana: 0, zamknieta: 0, doWyslania: 0 };
    const mdb = await getDb();
    const latest = mdb
      ? await mdb
          .select()
          .from(msgThreads)
          .where(inArray(msgThreads.status, ["nowa", "w_toku"]))
          .orderBy(desc(msgThreads.lastMessageAt))
          .limit(6)
      : [];
    const messages = {
      counts: mc,
      latest: latest.map(t => ({
        id: t.id,
        channel: t.channel,
        buyerName: t.buyerName,
        subject: t.subject,
        orderNumber: t.orderNumber,
        status: t.status,
        unread: t.unread,
        lastMessageAt: t.lastMessageAt,
      })),
    };

    return {
      messages,
      expiry,
      ordersInProgress: open
        .slice(0, 6)
        .map(o => ({
          id: o.id,
          title: o.title,
          stage: o.stage,
          progress: o.progress,
          problemCount: o.problemCount,
          lineCount: o.lineCount,
        })),
      openOrdersCount: open.length,
      deadlines,
      rawShortage,
      supplyIssues,
      mmPending,
      noWaybills,
      problems,
      blocked,
      reminders,
      recent,
      zeroFba,
      months,
    };
  }),
});

/**
 * Kolejka na Slacka: nowe zgłoszenia błędów (#strona_poprawki) i przypomnienia, których termin minął (#powiadomienia-sprzedazowe).
 * Odczytuje ją zaplanowane zadanie Claude (przez przeglądarkę na laptopie), wysyła wiadomości i potwierdza („ack”).
 */
export const slackQueueRouter = router({
  get: protectedProcedure.query(async () => {
    await checkReminders();
    const d = await db();
    const bugs = (
      await d
        .select()
        .from(bugReports)
        .where(isNull(bugReports.slackSentAt))
        .orderBy(asc(bugReports.createdAt))
    ).map(b => ({
      id: b.id,
      text: b.text,
      page: b.page,
      who: b.who,
      role: b.role,
      createdAt: b.createdAt,
    }));
    const rem = await d
      .select()
      .from(productReminders)
      .where(
        and(
          isNull(productReminders.slackSentAt),
          isNull(productReminders.doneAt),
          lte(productReminders.dueDate, today())
        )
      );
    const prods = rem.length
      ? await d
          .select()
          .from(products)
          .where(
            inArray(
              products.id,
              rem.map(r => r.productId)
            )
          )
      : [];
    const byId = new Map(prods.map(p => [p.id, p]));
    const reminders = rem.map(r => {
      const p = byId.get(r.productId);
      return {
        id: r.id,
        product: p?.namePl || p?.ean || "?",
        ean: p?.ean ?? null,
        dueDate: r.dueDate,
        note: r.note,
        createdBy: r.createdBy,
        blocked: p?.orderBlocked ? p.orderBlockReason || "tak" : null,
      };
    });
    return { bugs, reminders };
  }),
  ack: protectedProcedure
    .input(
      z.object({
        bugIds: z.array(z.number().int()).max(500).default([]),
        reminderIds: z.array(z.number().int()).max(500).default([]),
      })
    )
    .mutation(async ({ input }) => {
      const d = await db();
      if (input.bugIds.length)
        await d
          .update(bugReports)
          .set({ slackSentAt: new Date() })
          .where(inArray(bugReports.id, input.bugIds));
      if (input.reminderIds.length)
        await d
          .update(productReminders)
          .set({ slackSentAt: new Date() })
          .where(inArray(productReminders.id, input.reminderIds));
      return { ok: true };
    }),
});
