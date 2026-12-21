import { z } from "zod";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  addTeamMember,
  createTicket,
  deleteTicket,
  findTicketBySheetReference,
  getSheetsConfig,
  getTicketById,
  listTeamMembers,
  listTeamPresence,
  listTickets,
  saveSheetsConfig,
  touchUserPresence,
  updateTicket,
} from "./db";
import { dashboardRouter } from "./dashboard";
import { productsRouter } from "./products";
import { ordersRouter } from "./orders";
import { backupsRouter } from "./backup";
import { shipmentsRouter } from "./shipments";
import { batchesRouter } from "./batches";
import { expiryChecksRouter } from "./expiryChecks";
import { messagesRouter } from "./messages";
import { accountsRouter } from "./accounts";
import { canSeeCustomerData, customerProcedure } from "./access";
import { roleFrom } from "./products";
import { errorLogRouter } from "./errorLog";
import {
  bugsRouter,
  dashboardExtraRouter,
  remindersRouter,
  slackQueueRouter,
  todosRouter,
} from "./extras";
import { alertsRouter, dashboardLayoutRouter, DEFAULT_SALES_SHEET, salesRouter } from "./sales";
import {
  appendTicketToSheet,
  extractSheetRow,
  getSheetTabName,
  readTicketsFromSheet,
  testSheetsConnection,
  updateTicketInSheet,
  writeTechnicalIdToSheet,
} from "./sheets";

const textField = z.string().optional().nullable();
export const ticketFields = z.object({
  recordType: z.enum(["reklamacja", "zwrot"]).optional().nullable(),
  ticketDate: textField,
  orderNumber: textField,
  claimNumber: textField,
  amount: textField,
  currency: textField,
  caseType: textField,
  reason: textField,
  channel: textField,
  rw: textField,
  status: textField,
  product: textField,
  notes: textField,
  author: textField,
});

function normalized(value?: string | null) {
  const result = value?.trim() ?? "";
  return result || null;
}

function normalizeTicket(input: z.infer<typeof ticketFields>) {
  const recordType = input.recordType === "zwrot" ? "zwrot" : "reklamacja";
  return {
    recordType,
    ticketDate: normalized(input.ticketDate),
    orderNumber: normalized(input.orderNumber),
    claimNumber: normalized(input.claimNumber),
    amount: normalized(input.amount),
    currency: normalized(input.currency),
    caseType: normalized(input.caseType),
    reason: normalized(input.reason),
    channel: normalized(input.channel),
    rw: normalized(input.rw),
    status: normalized(input.status),
    product: normalized(input.product),
    notes: normalized(input.notes),
    author: normalized(input.author),
    month: getSheetTabName(normalized(input.ticketDate)),
    sheetTab: recordType === "zwrot" ? "Zwroty" : getSheetTabName(normalized(input.ticketDate)),
  };
}

/** Ochrona: reklamacje nie mogą zapisywać się do arkusza sprzedaży „Braki”. */
const SALES_SHEET_GUARD =
  "W ustawieniach Arkusza Google wpisany jest arkusz sprzedaży „Braki”. Wskaż arkusz z reklamacjami – zgłoszenie zapisano tylko w panelu.";
const isSalesSheet = (id: string) => !!id && id === DEFAULT_SALES_SHEET;

async function syncTicket(
  userId: number,
  ticket: NonNullable<Awaited<ReturnType<typeof getTicketById>>>
) {
  const config = await getSheetsConfig(userId);
  if (!config) return ticket;
  if (isSalesSheet(config.spreadsheetId))
    return updateTicket(ticket.id, userId, { syncStatus: "błąd", syncError: SALES_SHEET_GUARD });
  try {
    const response = ticket.sheetRow
      ? await updateTicketInSheet(config, ticket)
      : await appendTicketToSheet(config, ticket);
    return await updateTicket(ticket.id, userId, {
      syncStatus: "zsynchronizowane",
      syncError: null,
      sheetRow: ticket.sheetRow ?? extractSheetRow(response.updates?.updatedRange),
      sheetTab: ticket.sheetTab || getSheetTabName(ticket.ticketDate),
    });
  } catch (error) {
    return updateTicket(ticket.id, userId, {
      syncStatus: "błąd",
      syncError: error instanceof Error ? error.message : "Nieznany błąd",
    });
  }
}

async function refreshTicketsFromSheets(userId: number) {
  const config = await getSheetsConfig(userId);
  if (!config) return { imported: 0, error: null as string | null };
  if (isSalesSheet(config.spreadsheetId)) return { imported: 0, error: SALES_SHEET_GUARD };
  try {
    const rows = await readTicketsFromSheet(config);
    for (const row of rows) {
      const existing =
        (row.externalId ? await getTicketById(row.externalId, userId) : undefined) ??
        (await findTicketBySheetReference(userId, row.sheetTab, row.sheetRow));
      if (existing) {
        await updateTicket(existing.id, userId, { ...row.data, author: existing.author });
        continue;
      }
      const created = await createTicket({
        userId,
        ...row.data,
        month: row.sheetTab,
        syncStatus: "zsynchronizowane",
        syncError: null,
      } as any);
      if (!row.externalId)
        await writeTechnicalIdToSheet(config, row.sheetTab, row.sheetRow, created.id);
    }
    const importedKeys = new Set(
      rows.flatMap(row =>
        [
          row.externalId ? `id:${row.externalId}` : "",
          `ref:${row.sheetTab}:${row.sheetRow}`,
        ].filter(Boolean)
      )
    );
    for (const existing of await listTickets(userId)) {
      if (existing.syncStatus !== "zsynchronizowane" || !existing.sheetTab || !existing.sheetRow)
        continue;
      const stillExists =
        importedKeys.has(`id:${existing.id}`) ||
        importedKeys.has(`ref:${existing.sheetTab}:${existing.sheetRow}`);
      if (!stillExists)
        await updateTicket(existing.id, userId, {
          syncStatus: "usunięte",
          syncError: "Rekord nie występuje już w aktualnym źródle Google Sheets.",
        });
    }
    return { imported: rows.length, error: null as string | null };
  } catch (error) {
    return {
      imported: 0,
      error:
        error instanceof Error ? error.message : "Nie udało się odświeżyć danych z Google Sheets.",
    };
  }
}

export const appRouter = router({
  system: systemRouter,
  auth: accountsRouter,
  tickets: router({
    list: customerProcedure
      .input(
        z
          .object({
            month: z.number().int().min(1).max(12).optional(),
            year: z.number().int().min(2020).max(2100).optional(),
            recordType: z.enum(["reklamacja", "zwrot"]).optional(),
            refresh: z.boolean().optional(),
          })
          .optional()
      )
      .query(async ({ ctx, input }) => {
        const refresh = input?.refresh
          ? await refreshTicketsFromSheets(ctx.user.id)
          : { error: null };
        return { items: await listTickets(ctx.user.id, input), refreshError: refresh.error };
      }),
    refresh: customerProcedure.mutation(({ ctx }) => refreshTicketsFromSheets(ctx.user.id)),
    create: customerProcedure.input(ticketFields).mutation(async ({ ctx, input }) => {
      const ticket = await createTicket({
        userId: ctx.user.id,
        ...normalizeTicket(input),
        syncStatus: "niezsynchronizowane",
      } as any);
      return syncTicket(ctx.user.id, ticket);
    }),
    update: customerProcedure
      .input(ticketFields.partial().extend({ id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...draft } = input;
        const current = await getTicketById(id, ctx.user.id);
        if (!current) throw new Error("Nie znaleziono zgłoszenia");
        const currentRecordType = current.recordType === "zwrot" ? "zwrot" : "reklamacja";
        const ticket = await updateTicket(id, ctx.user.id, {
          ...normalizeTicket({ ...current, ...draft, recordType: currentRecordType } as z.input<
            typeof ticketFields
          >),
          syncStatus: "niezsynchronizowane",
          syncError: null,
        } as any);
        if (!ticket) throw new Error("Nie znaleziono zgłoszenia");
        return syncTicket(ctx.user.id, ticket);
      }),
    remove: customerProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ ctx, input }) => deleteTicket(input.id, ctx.user.id)),
  }),
  team: router({
    list: protectedProcedure.query(({ ctx }) => listTeamMembers(ctx.user.id)),
    create: protectedProcedure
      .input(z.object({ name: z.string().trim().min(1).max(96) }))
      .mutation(({ ctx, input }) => addTeamMember(ctx.user.id, input.name, ctx.user.name)),
    presence: protectedProcedure.query(async ({ ctx }) => {
      await touchUserPresence(ctx.user.id);
      const members = await listTeamPresence();
      const now = Date.now();
      return members.map(member => ({
        ...member,
        active: now - new Date(member.lastSignedIn).getTime() < 90_000,
      }));
    }),
    heartbeat: protectedProcedure.mutation(({ ctx }) => touchUserPresence(ctx.user.id)),
  }),
  sheets: router({
    getConfig: protectedProcedure.query(async ({ ctx }) => {
      const config = await getSheetsConfig(ctx.user.id);
      return config ? { ...config, credentialJson: "" } : null;
    }),
    saveConfig: protectedProcedure
      .input(
        z.object({
          spreadsheetId: z.string().trim().min(1),
          credentialType: z.enum(["apiKey", "serviceAccount"]),
          credentialJson: z.string().trim().min(1),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const saved = await saveSheetsConfig({
          ...input,
          sheetName: "Automatycznie",
          userId: ctx.user.id,
        });
        return saved ? { ...saved, credentialJson: "" } : saved;
      }),
    test: protectedProcedure.mutation(async ({ ctx }) => {
      const config = await getSheetsConfig(ctx.user.id);
      if (!config) throw new Error("Najpierw zapisz konfigurację Google Sheets");
      return testSheetsConnection(config);
    }),
    testConfig: protectedProcedure
      .input(
        z.object({
          spreadsheetId: z.string().trim().min(1),
          credentialType: z.enum(["apiKey", "serviceAccount"]),
          credentialJson: z.string().trim().min(1),
        })
      )
      .mutation(({ input }) =>
        testSheetsConnection({
          ...input,
          sheetName: "Automatycznie",
          id: 0,
          userId: 0,
          updatedAt: new Date(),
        } as any)
      ),
  }),
  dashboard: dashboardRouter,
  sales: salesRouter,
  alerts: alertsRouter,
  layout: dashboardLayoutRouter,
  products: productsRouter,
  orders: ordersRouter,
  backups: backupsRouter,
  shipments: shipmentsRouter,
  batches: batchesRouter,
  expiryChecks: expiryChecksRouter,
  messages: messagesRouter,
  errors: errorLogRouter,
  reminders: remindersRouter,
  todos: todosRouter,
  bugs: bugsRouter,
  dashboardExtra: dashboardExtraRouter,
  slackQueue: slackQueueRouter,
});

export type AppRouter = typeof appRouter;
