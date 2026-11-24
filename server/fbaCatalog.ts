import { z } from "zod";
import { archiveMissingFbaCatalogProducts, createFbaCatalogProduct, getFbaCatalogProduct, getFbaCatalogProductByCode, getFbaSheetsConfig, getFbaWorkspaceUserId, listFbaCatalogProducts, markFbaCache, updateFbaCatalogProduct } from "./db";
import { extractFbaSheetRow, FbaCatalogCategory, readFbaAutocompleteRows, readFbaCatalogRows, syncFbaCatalogRecord } from "./fbaSheets";
import { protectedProcedure, router } from "./_core/trpc";

const category = z.enum(["single", "bundle"]);
const status = z.enum(["active", "archived"]);
const fields = z.object({
  category,
  namePl: z.string().trim().min(1, "Nazwa PL jest wymagana").max(255),
  nameDe: z.string().trim().max(255).optional().nullable(),
  eanSku: z.string().trim().min(1, "Kod EAN / SKU jest wymagany").max(128),
  cartonQuantity: z.number().int().positive("Ilość w kartonie musi być dodatnią liczbą całkowitą").optional().nullable(),
  status: status.optional(),
});

function nullable(value?: string | null) {
  const normalized = value?.trim() ?? "";
  return normalized || null;
}

async function syncCatalogMutation(userId: number, record: Awaited<ReturnType<typeof getFbaCatalogProduct>>) {
  if (!record) throw new Error("Nie znaleziono produktu katalogowego.");
  const config = await getFbaSheetsConfig(userId);
  if (!config) return { record, syncError: null as string | null };
  try {
    const response = await syncFbaCatalogRecord(config, record);
    const sheetRow = record.sheetRow ?? extractFbaSheetRow(response.updates?.updatedRange);
    const updated = await updateFbaCatalogProduct(record.id, userId, { sheetRow });
    await markFbaCache(userId, "sheets");
    return { record: updated ?? record, syncError: null as string | null };
  } catch (error) {
    return { record, syncError: error instanceof Error ? error.message : "Nie udało się wysłać produktu do Google Sheets." };
  }
}

export function mapFbaAutocompleteRow(row: Awaited<ReturnType<typeof readFbaAutocompleteRows>>[number]) {
  return { id: row.sheetRow, category: "single" as const, sheetRow: row.sheetRow, eanSku: row.values.eanSku, namePl: row.values.namePl, nameDe: row.values.nameDe, packagingWeight: row.values.packagingWeight };
}

async function reconcileFbaCatalogCategories(userId: number, categories: FbaCatalogCategory[]) {
  const config = await getFbaSheetsConfig(userId);
  if (!config) throw new Error("Najpierw skonfiguruj niezależny Arkusz Google modułu FBA.");
  let created = 0;
  let updated = 0;
  let archived = 0;
  for (const categoryValue of categories) {
    const rows = await readFbaCatalogRows(config, categoryValue);
    const presentIds: number[] = [];
    for (const row of rows) {
      const existing = row.id ? await getFbaCatalogProduct(row.id, userId) : await getFbaCatalogProductByCode(userId, categoryValue, row.values.eanSku);
      if (existing) {
        await updateFbaCatalogProduct(existing.id, userId, { ...row.values, category: categoryValue, sheetRow: row.sheetRow });
        presentIds.push(existing.id);
        updated += 1;
      } else {
        const createdRecord = await createFbaCatalogProduct({ userId, category: categoryValue, ...row.values, sheetRow: row.sheetRow });
        presentIds.push(createdRecord.id);
        created += 1;
      }
    }
    archived += await archiveMissingFbaCatalogProducts(userId, categoryValue, presentIds);
  }
  await markFbaCache(userId, "sheets");
  return { created, updated, archived };
}

export async function reconcileFbaCatalog(userId: number) {
  return reconcileFbaCatalogCategories(userId, ["single", "bundle"]);
}

export async function reconcileFbaCatalogCategory(userId: number, categoryValue: FbaCatalogCategory) {
  return reconcileFbaCatalogCategories(userId, [categoryValue]);
}

export const fbaCatalogRouter = router({
  autocomplete: router({
    list: protectedProcedure.input(z.object({ query: z.string().trim().max(255).optional() }).optional()).query(async ({ ctx, input }) => {
      const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
      const config = await getFbaSheetsConfig(workspaceUserId);
      if (!config) return [];
      const rows = await readFbaAutocompleteRows(config);
      const needle = input?.query?.toLocaleLowerCase("pl-PL");
      return rows.filter(row => !needle || [row.values.eanSku, row.values.namePl, row.values.nameDe, row.values.packagingWeight].some(value => value?.toLocaleLowerCase("pl-PL").includes(needle))).map(mapFbaAutocompleteRow);
    }),
  }),
  list: protectedProcedure.input(z.object({ category: category.optional(), query: z.string().trim().max(255).optional() }).optional()).query(async ({ ctx, input }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const items = await listFbaCatalogProducts(workspaceUserId, { category: input?.category });
    const needle = input?.query?.toLocaleLowerCase("pl-PL");
    if (!needle) return items;
    return items.filter(item => [item.namePl, item.nameDe, item.eanSku].some(value => value?.toLocaleLowerCase("pl-PL").includes(needle)));
  }),
  create: protectedProcedure.input(fields).mutation(async ({ ctx, input }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const record = await createFbaCatalogProduct({ userId: workspaceUserId, category: input.category, namePl: input.namePl, nameDe: nullable(input.nameDe), eanSku: input.eanSku, cartonQuantity: input.cartonQuantity ?? null, status: input.status ?? "active" });
    return syncCatalogMutation(workspaceUserId, record);
  }),
  update: protectedProcedure.input(fields.partial().extend({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const { id, ...draft } = input;
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const current = await getFbaCatalogProduct(id, workspaceUserId);
    if (!current) throw new Error("Nie znaleziono produktu katalogowego.");
    const record = await updateFbaCatalogProduct(id, workspaceUserId, {
      category: draft.category,
      namePl: draft.namePl?.trim(),
      nameDe: draft.nameDe === undefined ? undefined : nullable(draft.nameDe),
      eanSku: draft.eanSku?.trim(),
      cartonQuantity: draft.cartonQuantity === undefined ? undefined : draft.cartonQuantity,
      status: draft.status,
    });
    return syncCatalogMutation(workspaceUserId, record ?? current);
  }),
  archive: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const current = await getFbaCatalogProduct(input.id, workspaceUserId);
    if (!current) throw new Error("Nie znaleziono produktu katalogowego.");
    const record = await updateFbaCatalogProduct(input.id, workspaceUserId, { status: "archived" });
    return syncCatalogMutation(workspaceUserId, record ?? current);
  }),
  pushAll: protectedProcedure.mutation(async ({ ctx }) => {
    const workspaceUserId = await getFbaWorkspaceUserId(ctx.user.id);
    const items = await listFbaCatalogProducts(workspaceUserId, { includeArchived: true });
    const results = await Promise.all(items.map(item => syncCatalogMutation(workspaceUserId, item)));
    return { synced: results.filter(result => !result.syncError).length, errors: results.map(result => result.syncError).filter((error): error is string => Boolean(error)) };
  }),
  refreshCategory: protectedProcedure.input(z.object({ category })).mutation(async ({ ctx, input }) => reconcileFbaCatalogCategory(await getFbaWorkspaceUserId(ctx.user.id), input.category)),
  refresh: protectedProcedure.mutation(async ({ ctx }) => reconcileFbaCatalog(await getFbaWorkspaceUserId(ctx.user.id))),
});
