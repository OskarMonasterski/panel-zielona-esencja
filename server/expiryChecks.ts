import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  batches,
  expiryCheckItems,
  expiryChecks,
  products,
  type ExpiryCheckItemRow,
  type ExpiryCheckRow,
} from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { roleFrom, type Role } from "./products";
import {
  addBatch,
  changeBatchDate,
  db,
  findBatch,
  getBatch,
  keyOf,
  logEvent,
  requireEditor,
  setDismissed,
  today,
} from "./batches";
import { NOTE_MAX } from "./batchesLogic";
import { daysLeft, expiryStatus, type ExpiryStatus } from "../shared/expiry";
import { checkSummary, checkTitle, type CheckResult } from "./expiryChecksLogic";

/**
 * Kontrole terminów – jak zamówienia: tworzysz listę (wszystkie partie), magazyn sprawdza (OK, ilość, data, zeszło,
 * dopisanie znalezionej partii), „Zakończ” zapisuje kto i kiedy. Zakończona kontrola zostaje w historii bez zmian.
 */
const whoReq = z.string().trim().min(1, "Wpisz swoje imię w „Podpisujesz się jako”").max(80);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.number().int().positive();

async function getCheck(checkId: number) {
  const d = await db();
  const c = (await d.select().from(expiryChecks).where(eq(expiryChecks.id, checkId)).limit(1))[0];
  if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono kontroli" });
  return c;
}
const requireOpen = (c: ExpiryCheckRow) => {
  if (c.status !== "w_toku")
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Ta kontrola jest już zakończona – zmiany robisz w nowej kontroli albo na liście partii.",
    });
};
async function getItem(itemId: number) {
  const d = await db();
  const it = (
    await d.select().from(expiryCheckItems).where(eq(expiryCheckItems.id, itemId)).limit(1)
  )[0];
  if (!it) throw new TRPCError({ code: "NOT_FOUND", message: "Nie znaleziono pozycji kontroli" });
  const c = await getCheck(it.checkId);
  requireOpen(c);
  return it;
}
/** Partia pozycji – po id, a gdy zmieniła się data/została połączona – po EAN i dacie. */
async function batchOf(it: ExpiryCheckItemRow) {
  const d = await db();
  if (it.batchId) {
    const b = (await d.select().from(batches).where(eq(batches.id, it.batchId)).limit(1))[0];
    if (b) return b;
  }
  return findBatch(it.ean, it.newDate ?? it.expDate);
}
async function setItem(itemId: number, patch: Partial<ExpiryCheckItemRow>) {
  const d = await db();
  await d.update(expiryCheckItems).set(patch).where(eq(expiryCheckItems.id, itemId));
}

async function markOk(it: ExpiryCheckItemRow, who: string, role: Role) {
  const d = await db();
  const b = await batchOf(it);
  if (!b)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Tej partii już nie ma na liście terminów.",
    });
  await d
    .update(batches)
    .set({ checkedAt: new Date(), checkedBy: who })
    .where(eq(batches.id, b.id));
  await logEvent(b, "sprawdzono (kontrola)", b.qty, b.qty, who, role);
  await setItem(it.id, {
    result: it.result === "dodano" ? "dodano" : it.result === "nowa_data" ? "nowa_data" : "ok",
    qtyAfter: b.qty,
    who,
    at: new Date(),
    batchId: b.id,
  });
}

async function listChecks() {
  const d = await db();
  const checks = await d.select().from(expiryChecks).orderBy(desc(expiryChecks.createdAt));
  if (!checks.length) return [];
  const items = await d
    .select({ checkId: expiryCheckItems.checkId, result: expiryCheckItems.result })
    .from(expiryCheckItems)
    .where(
      inArray(
        expiryCheckItems.checkId,
        checks.map(c => c.id)
      )
    );
  return checks.map(c => {
    const its = items.filter(i => i.checkId === c.id);
    return {
      ...c,
      summary: c.summary
        ? (JSON.parse(c.summary) as ReturnType<typeof checkSummary>)
        : checkSummary(its.map(i => i.result as CheckResult | null)),
    };
  });
}

/** Stan kontroli dla Pulpitu i widżetów. */
export async function checksOverview() {
  const all = await listChecks();
  const month = today().slice(0, 7);
  const open = all.find(c => c.status === "w_toku") ?? null;
  const doneThisMonth = all.find(c => c.status === "zakonczona" && c.month === month) ?? null;
  const lastDone = all.find(c => c.status === "zakonczona") ?? null;
  return { month, open, doneThisMonth, lastDone, dayOfMonth: Number(today().slice(8, 10)) };
}

export const expiryChecksRouter = router({
  list: protectedProcedure.query(() => listChecks()),
  overview: protectedProcedure.query(() => checksOverview()),

  get: protectedProcedure.input(z.object({ id })).query(async ({ input }) => {
    const d = await db();
    const c = await getCheck(input.id);
    const its = await d
      .select()
      .from(expiryCheckItems)
      .where(eq(expiryCheckItems.checkId, c.id))
      .orderBy(asc(expiryCheckItems.position), asc(expiryCheckItems.id));
    const names = new Map(
      (await d.select({ ean: products.ean, namePl: products.namePl }).from(products)).map(p => [
        p.ean,
        p.namePl,
      ])
    );
    const live = new Map((await d.select().from(batches)).map(b => [b.id, b]));
    const t = today();
    const items = its.map(it => {
      const date = it.newDate ?? it.expDate;
      const days = daysLeft(date, t);
      const b = it.batchId ? live.get(it.batchId) : undefined;
      return {
        ...it,
        name: names.get(it.ean) ?? it.name ?? "Produkt spoza Menedżera",
        inCatalog: names.has(it.ean),
        date,
        days,
        status: expiryStatus(days) as ExpiryStatus,
        qtyNow: b?.qty ?? it.qtyAfter ?? it.qtyBefore,
        noteNow: b?.note ?? it.note,
        batchGone: !b && it.result !== "zeszlo",
      };
    });
    return {
      check: {
        ...c,
        summary: c.summary
          ? (JSON.parse(c.summary) as ReturnType<typeof checkSummary>)
          : checkSummary(its.map(i => i.result as CheckResult | null)),
      },
      items,
    };
  }),

  /** Nowa kontrola: wszystkie partie z listy terminów, od najkrótszego terminu. Jedna otwarta naraz. */
  create: protectedProcedure.input(z.object({ who: whoReq })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req);
    requireEditor(role);
    const d = await db();
    const open = (
      await d.select().from(expiryChecks).where(eq(expiryChecks.status, "w_toku")).limit(1)
    )[0];
    if (open) return { id: open.id, existed: true };
    const month = today().slice(0, 7);
    const sameMonth = (
      await d
        .select({ id: expiryChecks.id })
        .from(expiryChecks)
        .where(eq(expiryChecks.month, month))
    ).length;
    const [c] = await d
      .insert(expiryChecks)
      .values({ month, title: checkTitle(month, sameMonth + 1), createdBy: input.who })
      .returning();
    const rows = (await d.select().from(batches)).sort((a, b) =>
      a.expDate.localeCompare(b.expDate)
    );
    for (let i = 0; i < rows.length; i += 200) {
      await d
        .insert(expiryCheckItems)
        .values(
          rows
            .slice(i, i + 200)
            .map((b, k) => ({
              checkId: c.id,
              batchId: b.id,
              ean: b.ean,
              name: b.name,
              expDate: b.expDate,
              qtyBefore: b.qty,
              note: b.note,
              position: i + k,
            }))
        );
    }
    return { id: c.id, existed: false };
  }),

  /** OK dla jednej albo wielu pozycji naraz („Zaznacz wszystkie → OK”). */
  ok: protectedProcedure
    .input(z.object({ itemIds: z.array(id).min(1).max(2000), who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      let done = 0;
      const failed: number[] = [];
      for (const itemId of input.itemIds) {
        const it = await getItem(itemId);
        if (it.result === "zeszlo") continue;
        try {
          await markOk(it, input.who, role);
          done++;
        } catch {
          failed.push(itemId);
        }
      }
      return { done, failed };
    }),

  /** Poprawiona ilość (0 = zeszło). Pusta = ilość nieznana, ale partia sprawdzona. */
  setQty: protectedProcedure
    .input(
      z.object({ itemId: id, qty: z.number().int().min(0).max(1_000_000).nullable(), who: whoReq })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const it = await getItem(input.itemId);
      const b = await batchOf(it);
      if (!b)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Tej partii już nie ma na liście terminów.",
        });
      if (input.qty === 0) {
        await d.delete(batches).where(eq(batches.id, b.id));
        await setDismissed(keyOf(b.ean, b.expDate), true);
        await logEvent(b, "zeszło (kontrola)", b.qty, 0, input.who, role);
        await setItem(it.id, {
          result: "zeszlo",
          qtyAfter: 0,
          note: b.note,
          who: input.who,
          at: new Date(),
        });
        return { result: "zeszlo" };
      }
      await d
        .update(batches)
        .set({ qty: input.qty, checkedAt: new Date(), checkedBy: input.who })
        .where(eq(batches.id, b.id));
      await logEvent(
        b,
        input.qty === b.qty ? "sprawdzono (kontrola)" : "korekta (kontrola)",
        b.qty,
        input.qty,
        input.who,
        role
      );
      const result =
        it.result === "dodano" || it.result === "nowa_data"
          ? it.result
          : input.qty === it.qtyBefore
            ? "ok"
            : "korekta";
      await setItem(it.id, {
        result,
        qtyAfter: input.qty,
        who: input.who,
        at: new Date(),
        batchId: b.id,
      });
      return { result };
    }),

  zeszlo: protectedProcedure
    .input(z.object({ itemId: id, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const it = await getItem(input.itemId);
      const b = await batchOf(it);
      if (b) {
        await d.delete(batches).where(eq(batches.id, b.id));
        await setDismissed(keyOf(b.ean, b.expDate), true);
        await logEvent(b, "zeszło (kontrola)", b.qty, 0, input.who, role);
      }
      await setItem(it.id, {
        result: "zeszlo",
        qtyAfter: 0,
        note: b?.note ?? it.note,
        who: input.who,
        at: new Date(),
      });
      return { ok: true };
    }),

  setDate: protectedProcedure
    .input(z.object({ itemId: id, expDate: day, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const it = await getItem(input.itemId);
      const b = await batchOf(it);
      if (!b)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Tej partii już nie ma na liście terminów.",
        });
      const r = await changeBatchDate(b, input.expDate, input.who, role);
      await setItem(it.id, {
        result:
          input.expDate === it.expDate ? "ok" : it.result === "dodano" ? "dodano" : "nowa_data",
        newDate: input.expDate === it.expDate ? null : input.expDate,
        batchId: r.id,
        qtyAfter: b.qty,
        who: input.who,
        at: new Date(),
      });
      return { merged: r.merged };
    }),

  /** Cofnięcie wyniku pozycji: przywraca partię („Zeszło”), poprzednią datę albo ilość. */
  reset: protectedProcedure
    .input(z.object({ itemId: id, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const it = await getItem(input.itemId);
      if (it.result === "dodano")
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Partię dopisaną w kontroli usuń przyciskiem „Zeszło”.",
        });
      if (it.result === "zeszlo") {
        const r = await addBatch(it.ean, it.newDate ?? it.expDate, it.qtyBefore, input.who, role, {
          name: it.name,
          note: it.note,
          kind: "cofnięto (kontrola)",
          markChecked: false,
        });
        await setDismissed(keyOf(it.ean, it.newDate ?? it.expDate), false);
        await setItem(it.id, { result: null, qtyAfter: null, batchId: r.id, who: null, at: null });
        return { ok: true };
      }
      const b = await batchOf(it);
      if (b && it.newDate) {
        const r = await changeBatchDate(b, it.expDate, input.who, role);
        await setItem(it.id, { batchId: r.id });
      }
      if (b && it.qtyAfter !== it.qtyBefore) {
        await d
          .update(batches)
          .set({ qty: it.qtyBefore })
          .where(eq(batches.id, it.batchId ?? b.id));
        await logEvent(
          b,
          "cofnięto korektę (kontrola)",
          it.qtyAfter,
          it.qtyBefore,
          input.who,
          role
        );
      }
      await setItem(it.id, { result: null, qtyAfter: null, newDate: null, who: null, at: null });
      return { ok: true };
    }),

  /** Partia znaleziona na półce, której nie było na liście. */
  add: protectedProcedure
    .input(
      z.object({
        checkId: id,
        ean: z
          .string()
          .trim()
          .regex(/^\d{6,14}$/, "EAN to 6–14 cyfr"),
        name: z.string().trim().max(200).nullable().optional(),
        expDate: day,
        qty: z.number().int().min(1).max(1_000_000).nullable().optional(),
        note: z.string().trim().max(NOTE_MAX).nullable().optional(),
        who: whoReq,
      })
    )
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const c = await getCheck(input.checkId);
      requireOpen(c);
      await setDismissed(keyOf(input.ean, input.expDate), false);
      const r = await addBatch(input.ean, input.expDate, input.qty ?? null, input.who, role, {
        name: input.name,
        note: input.note,
        kind: "dodano (kontrola)",
      });
      const existing = (
        await d
          .select()
          .from(expiryCheckItems)
          .where(and(eq(expiryCheckItems.checkId, c.id), eq(expiryCheckItems.batchId, r.id)))
          .limit(1)
      )[0];
      if (existing) {
        await setItem(existing.id, {
          result: existing.result ?? "ok",
          qtyAfter: r.qty,
          who: input.who,
          at: new Date(),
        });
        return { merged: true };
      }
      const max = (
        await d
          .select({ p: expiryCheckItems.position })
          .from(expiryCheckItems)
          .where(eq(expiryCheckItems.checkId, c.id))
      ).reduce((a, x) => Math.max(a, x.p), 0);
      await d
        .insert(expiryCheckItems)
        .values({
          checkId: c.id,
          batchId: r.id,
          ean: input.ean,
          name: input.name || null,
          expDate: input.expDate,
          qtyBefore: null,
          qtyAfter: r.qty,
          note: input.note || null,
          result: "dodano",
          who: input.who,
          at: new Date(),
          position: max + 1,
        });
      return { merged: false };
    }),

  /** Zakończenie: zapisuje kto, kiedy i podsumowanie. Niesprawdzone pozycje zostają opisane jako niesprawdzone. */
  finish: protectedProcedure
    .input(z.object({ id, who: whoReq }))
    .mutation(async ({ ctx, input }) => {
      const role = roleFrom(ctx.req);
      requireEditor(role);
      const d = await db();
      const c = await getCheck(input.id);
      requireOpen(c);
      const its = await d
        .select({ result: expiryCheckItems.result })
        .from(expiryCheckItems)
        .where(eq(expiryCheckItems.checkId, c.id));
      const summary = checkSummary(its.map(i => i.result as CheckResult | null));
      await d
        .update(expiryChecks)
        .set({
          status: "zakonczona",
          finishedBy: input.who,
          finishedAt: new Date(),
          summary: JSON.stringify(summary),
        })
        .where(eq(expiryChecks.id, c.id));
      return summary;
    }),

  /** Usunięcie otwartej kontroli, w której nic jeszcze nie sprawdzono (np. założonej przez pomyłkę). */
  remove: protectedProcedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const role = roleFrom(ctx.req);
    requireEditor(role);
    const d = await db();
    const c = await getCheck(input.id);
    requireOpen(c);
    const its = await d
      .select({ result: expiryCheckItems.result })
      .from(expiryCheckItems)
      .where(eq(expiryCheckItems.checkId, c.id));
    if (its.some(i => i.result))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "W tej kontroli są już sprawdzone pozycje – zakończ ją zamiast usuwać.",
      });
    await d.delete(expiryCheckItems).where(eq(expiryCheckItems.checkId, c.id));
    await d.delete(expiryChecks).where(eq(expiryChecks.id, c.id));
    return { ok: true };
  }),
});
