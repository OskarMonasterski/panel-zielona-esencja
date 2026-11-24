import { z } from "zod";
import { createFbaBundle, createFbaOrder, createFbaProduct, deleteFbaBundle, deleteFbaOrder, deleteFbaProduct, getFbaBundle, getFbaCacheMeta, getFbaOrder, getFbaProduct, getFbaSheetsConfig, getFbaWorkspaceUserId, listFbaBundles, listFbaOrders, listFbaProducts, markFbaCache, saveFbaSheetsConfig, updateFbaBundle, updateFbaOrder, updateFbaProduct } from "./db";
import { extractFbaSheetRow, readFbaSheetRows, syncFbaRecord, testFbaSheetsConnection } from "./fbaSheets";
import { createFbaWebhookToken } from "./fbaWebhook";
import { protectedProcedure, router } from "./_core/trpc";

const optionalText = z.string().trim().max(5000).optional().nullable();
const productFields = z.object({
  sku: z.string().trim().min(1, "Kod EAN / SKU produktu jest wymagany").max(128),
  name: optionalText,
  cartonQuantity: z.number().int().positive("Ilość w kartonie musi być dodatnią liczbą całkowitą").optional().nullable(),
});
const bundleFields = z.object({
  bundleSku: z.string().trim().min(1, "SKU zestawu jest wymagane").max(128),
  name: optionalText,
  cartonQuantity: z.number().int().positive("Ilość w kartonie musi być dodatnią liczbą całkowitą").optional().nullable(),
});
export const fbaOrderFields = z.object({
  productSku: z.string().trim().min(1, "Kod EAN / SKU jest wymagany").max(128),
  productName: optionalText,
  productNameDe: optionalText,
  cartonQuantity: z.number().int().positive("Ilość w kartonie musi być dodatnią liczbą całkowitą").optional().nullable(),
  quantity: z.number().int().positive("Ilość musi być dodatnią liczbą całkowitą"),
  status: optionalText,
  warehouseNotes: optionalText,
  packagingWeight: optionalText,
  amazonTitleDe: optionalText,
});

function text(value?: string | null) {
  const result = value?.trim() ?? "";
  return result || null;
}

function decimal(value?: string | null) {
  const normalized = text(value)?.replace(",", ".");
  if (!normalized) return null;
  if (!Number.isFinite(Number(normalized))) throw new Error("Wartość liczbowa ma nieprawidłowy format.");
  return normalized;
}

async function syncAfterMutation(userId: number, entity: "products" | "bundles" | "orders", record: any) {
  const config = await getFbaSheetsConfig(userId);
  if (!config) return { record, syncError: null as string | null };
  try {
    const response = await syncFbaRecord(config, entity, record);
    const sheetRow = record.sheetRow ?? extractFbaSheetRow(response.updates?.updatedRange);
    const updated = entity === "products"
      ? await updateFbaProduct(record.id, userId, { sheetRow })
      : entity === "bundles"
        ? await updateFbaBundle(record.id, userId, { sheetRow })
        : await updateFbaOrder(record.id, userId, { sheetRow });
    await markFbaCache(userId, "sheets");
    return { record: updated ?? record, syncError: null as string | null };
  } catch (error) {
    return { record, syncError: error instanceof Error ? error.message : "Nie udało się zsynchronizować danych FBA." };
  }
}

export async function refreshFbaFromSheets(userId: number) {
  const config = await getFbaSheetsConfig(userId);
  if (!config) throw new Error("Najpierw skonfiguruj niezależny Arkusz Google modułu FBA.");
  const [products, bundles, orders] = await Promise.all([readFbaSheetRows(config, "products"), readFbaSheetRows(config, "bundles"), readFbaSheetRows(config, "orders")]);
  let imported = 0;
  let removed = 0;
  for (const row of products) {
    const current = row.id ? await getFbaProduct(row.id, userId) : undefined;
    if (current) await updateFbaProduct(current.id, userId, { ...row.values, sheetRow: row.sheetRow } as any);
    else if (typeof row.values.sku === "string" && row.values.sku) { await createFbaProduct({ userId, ...row.values, sheetRow: row.sheetRow } as any); }
    imported += 1;
  }
  for (const row of bundles) {
    const current = row.id ? await getFbaBundle(row.id, userId) : undefined;
    if (current) await updateFbaBundle(current.id, userId, { ...row.values, sheetRow: row.sheetRow } as any);
    else if (typeof row.values.bundleSku === "string" && row.values.bundleSku) { await createFbaBundle({ userId, ...row.values, sheetRow: row.sheetRow } as any); }
    imported += 1;
  }
  for (const row of orders) {
    const current = row.id ? await getFbaOrder(row.id, userId) : undefined;
    if (current) await updateFbaOrder(current.id, userId, { ...row.values, sheetRow: row.sheetRow } as any);
    else if (typeof row.values.productSku === "string" && row.values.productSku && Number.isInteger(row.values.quantity) && Number(row.values.quantity) > 0) { await createFbaOrder({ userId, ...row.values, sheetRow: row.sheetRow } as any); }
    imported += 1;
  }
  const presentOrderRows = new Set(orders.map(row => row.sheetRow));
  const existingOrders = await listFbaOrders(userId);
  for (const order of existingOrders) {
    if (order.sheetRow && !presentOrderRows.has(order.sheetRow)) { await deleteFbaOrder(order.id, userId); removed += 1; }
  }
  await markFbaCache(userId, "sheets");
  return { imported, removed };
}

export const fbaRouter = router({
  meta: protectedProcedure.query(async ({ ctx }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const config = await getFbaSheetsConfig(workspaceUserId);
    return { userId: workspaceUserId, spreadsheetId: config?.spreadsheetId ?? null, singlesTabName: config?.singlesTabName ?? "FBA_Katalog_Pojedyńcze", bundlesTabName: config?.bundlesTabName ?? "FBA_Katalog_Zestawy", autocompleteTabName: config?.autocompleteTabName ?? "Katalog_Pojedyńcze", cache: await getFbaCacheMeta(workspaceUserId), sheetsConfigured: Boolean(config), webhookToken: createFbaWebhookToken(workspaceUserId) };
  }),
  settings: router({
    getConfig: protectedProcedure.query(async ({ ctx }) => {
      const config = await getFbaSheetsConfig(await getFbaWorkspaceUserId(ctx.user.id));
      return config ? { ...config, credentialJson: "", credentialConfigured: Boolean(config.credentialJson) } : null;
    }),
    saveConfig: protectedProcedure.input(z.object({
      spreadsheetId: z.string().trim().min(1, "Podaj identyfikator arkusza FBA."),
      singlesTabName: z.string().trim().min(1),
      bundlesTabName: z.string().trim().min(1),
      autocompleteTabName: z.string().trim().min(1).default("Katalog_Pojedyńcze"),
      credentialType: z.enum(["apiKey", "serviceAccount"]),
      credentialJson: z.string().trim().optional(),
    })).mutation(async ({ ctx, input }) => {
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const current = await getFbaSheetsConfig(workspaceUserId);
      const credentialJson = input.credentialJson || current?.credentialJson;
      if (!credentialJson) throw new Error("Podaj klucz API lub JSON konta serwisowego dla niezależnego arkusza FBA.");
      const saved = await saveFbaSheetsConfig({ ...input, credentialJson, userId: workspaceUserId });
      return { ...saved, credentialJson: "" };
    }),
    test: protectedProcedure.mutation(async ({ ctx }) => {
      const config = await getFbaSheetsConfig(await getFbaWorkspaceUserId(ctx.user.id));
      if (!config) throw new Error("Najpierw zapisz konfigurację nowego arkusza FBA.");
      return testFbaSheetsConnection(config);
    }),
  }),
  products: router({
    list: protectedProcedure.query(async ({ ctx }) => listFbaProducts(await getFbaWorkspaceUserId(ctx.user.id))),
    create: protectedProcedure.input(productFields).mutation(async ({ ctx, input }) => {
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const record = await createFbaProduct({ userId: workspaceUserId, sku: input.sku, name: text(input.name), cartonQuantity: input.cartonQuantity ?? null } as any);
      return syncAfterMutation(workspaceUserId, "products", record);
    }),
    update: protectedProcedure.input(productFields.partial().extend({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const { id, ...draft } = input;
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const record = await getFbaProduct(id, workspaceUserId);
      if (!record) throw new Error("Nie znaleziono produktu FBA.");
      const updated = await updateFbaProduct(id, workspaceUserId, { sku: draft.sku?.trim(), name: text(draft.name), cartonQuantity: draft.cartonQuantity ?? null } as any);
      return syncAfterMutation(workspaceUserId, "products", updated ?? record);
    }),
    remove: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => deleteFbaProduct(input.id, await getFbaWorkspaceUserId(ctx.user.id))),
  }),
  bundles: router({
    list: protectedProcedure.query(async ({ ctx }) => listFbaBundles(await getFbaWorkspaceUserId(ctx.user.id))),
    create: protectedProcedure.input(bundleFields).mutation(async ({ ctx, input }) => {
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const record = await createFbaBundle({ userId: workspaceUserId, bundleSku: input.bundleSku, name: text(input.name), cartonQuantity: input.cartonQuantity ?? null } as any);
      return syncAfterMutation(workspaceUserId, "bundles", record);
    }),
    update: protectedProcedure.input(bundleFields.partial().extend({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const { id, ...draft } = input;
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const record = await getFbaBundle(id, workspaceUserId);
      if (!record) throw new Error("Nie znaleziono zestawu FBA.");
      const updated = await updateFbaBundle(id, workspaceUserId, { bundleSku: draft.bundleSku?.trim(), name: text(draft.name), cartonQuantity: draft.cartonQuantity ?? null } as any);
      return syncAfterMutation(workspaceUserId, "bundles", updated ?? record);
    }),
    remove: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => deleteFbaBundle(input.id, await getFbaWorkspaceUserId(ctx.user.id))),
  }),
  orders: router({
    list: protectedProcedure.query(async ({ ctx }) => listFbaOrders(await getFbaWorkspaceUserId(ctx.user.id))),
    create: protectedProcedure.input(fbaOrderFields).mutation(async ({ ctx, input }) => {
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const record = await createFbaOrder({ userId: workspaceUserId, productSku: input.productSku, productName: text(input.productName), productNameDe: text(input.productNameDe), cartonQuantity: input.cartonQuantity ?? null, quantity: input.quantity, status: text(input.status) ?? "Dostępny", warehouseNotes: text(input.warehouseNotes), packagingWeight: text(input.packagingWeight), amazonTitleDe: text(input.amazonTitleDe) });
      return syncAfterMutation(workspaceUserId, "orders", record);
    }),
    update: protectedProcedure.input(fbaOrderFields.partial().extend({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      const { id, ...draft } = input;
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const record = await getFbaOrder(id, workspaceUserId);
      if (!record) throw new Error("Nie znaleziono zamówienia FBA.");
      const updated = await updateFbaOrder(id, workspaceUserId, { productSku: draft.productSku?.trim(), productName: text(draft.productName), productNameDe: text(draft.productNameDe), cartonQuantity: draft.cartonQuantity ?? null, quantity: draft.quantity, status: text(draft.status), warehouseNotes: text(draft.warehouseNotes), packagingWeight: text(draft.packagingWeight), amazonTitleDe: text(draft.amazonTitleDe) } as any);
      return syncAfterMutation(workspaceUserId, "orders", updated ?? record);
    }),
    remove: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => deleteFbaOrder(input.id, await getFbaWorkspaceUserId(ctx.user.id))),
  }),
  syncAll: protectedProcedure.mutation(async ({ ctx }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const [products, bundles, orders] = await Promise.all([listFbaProducts(workspaceUserId), listFbaBundles(workspaceUserId), listFbaOrders(workspaceUserId)]);
    const results = await Promise.all([...products.map(record => syncAfterMutation(workspaceUserId, "products", record)), ...bundles.map(record => syncAfterMutation(workspaceUserId, "bundles", record)), ...orders.map(record => syncAfterMutation(workspaceUserId, "orders", record))]);
    return { synced: results.filter(result => !result.syncError).length, errors: results.map(result => result.syncError).filter((error): error is string => Boolean(error)) };
  }),
  refresh: protectedProcedure.mutation(async ({ ctx }) => refreshFbaFromSheets(await getFbaWorkspaceUserId(ctx.user.id))),
});
