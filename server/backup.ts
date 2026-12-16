import { requireLoginFor } from "./accounts";
import { ENV } from "./_core/env";
import { TRPCError } from "@trpc/server";
import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { Express } from "express";
import { protectedProcedure, router } from "./_core/trpc";
import { dataDir, getDb } from "./db";
import { describeError, logError } from "./errorLog";

/** Automatyczne kopie zapasowe bazy: jedna dziennie (zachowujemy 14 ostatnich) + ręcznie „Zrób kopię teraz”. */
const KEEP = 14;
export const backupDir = () => path.join(dataDir(), "kopie");
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function listBackups() {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter(f => /^bok-.*\.db$/.test(f))
    .map(f => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, at: st.mtime };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function makeBackup(kind: "auto" | "reczna" = "auto") {
  const db = await getDb();
  if (!db) throw new Error("Baza danych jest niedostępna");
  fs.mkdirSync(backupDir(), { recursive: true });
  const t = new Date();
  const name =
    kind === "auto"
      ? `bok-${stamp(t)}.db`
      : `bok-${stamp(t)}_${String(t.getHours()).padStart(2, "0")}${String(t.getMinutes()).padStart(2, "0")}-reczna.db`;
  const file = path.join(backupDir(), name);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  // VACUUM INTO tworzy spójną kopię nawet przy działającym panelu
  await db.run(sql.raw(`VACUUM INTO '${file.replace(/'/g, "''")}'`));
  const auto = listBackups().filter(b => !b.name.includes("-reczna"));
  for (const old of auto.slice(KEEP)) {
    try {
      fs.unlinkSync(path.join(backupDir(), old.name));
    } catch {
      /* */
    }
  }
  const manual = listBackups().filter(b => b.name.includes("-reczna"));
  for (const old of manual.slice(10)) {
    try {
      fs.unlinkSync(path.join(backupDir(), old.name));
    } catch {
      /* */
    }
  }
  return { name, size: fs.statSync(file).size };
}

export function startBackupScheduler() {
  const run = async () => {
    try {
      if (!fs.existsSync(path.join(backupDir(), `bok-${stamp()}.db`))) {
        const b = await makeBackup("auto");
        console.log(`[Kopia] Zapisano ${b.name}`);
      }
    } catch (e) {
      console.warn("[Kopia] Nie udało się zrobić kopii:", e);
      void logError("zadanie", `Automatyczna kopia bazy: ${describeError(e).message}`, {
        detail: describeError(e).detail,
      });
    }
  };
  setTimeout(run, 60_000);
  setInterval(run, 60 * 60_000);
}

/** Na serwerze z kontami kopie bazy widzi i robi tylko administrator. */
function adminOnly(user: { role: string } | null) {
  if (ENV.loginMode && user?.role !== "admin")
    throw new TRPCError({ code: "FORBIDDEN", message: "Kopie bazy – tylko administrator." });
}

export function registerBackupRoutes(app: Express) {
  app.get("/api/kopie/:name", requireLoginFor({ admin: true }), (req, res) => {
    const name = path.basename(String(req.params.name));
    const file = path.join(backupDir(), name);
    if (!/^bok-.*\.db$/.test(name) || !fs.existsSync(file)) {
      res.status(404).send("Brak kopii");
      return;
    }
    res.download(file, name);
  });
}

export const backupsRouter = router({
  list: protectedProcedure.query(({ ctx }) => {
    adminOnly(ctx.user);
    return { dir: backupDir(), items: listBackups() };
  }),
  create: protectedProcedure.mutation(({ ctx }) => {
    adminOnly(ctx.user);
    return makeBackup("reczna");
  }),
});
