import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { startSalesScheduler } from "../sales";
import { registerOrderFileRoutes } from "../orders";
import { startReminderScheduler } from "../extras";
import { registerBackupRoutes, startBackupScheduler } from "../backup";
import { registerShipmentFileRoutes } from "../shipments";
import { getDb, getUserByOpenId } from "../db";
import { sheetsConfigs } from "../../drizzle/schema";
import { ensureAdminAccount, userFromSession } from "../accounts";
import { ENV } from "./env";
import { createContext } from "./context";
import { describeError, logError, startProcessErrorLogging } from "../errorLog";
import { serveStatic, setupVite } from "./vite";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Wersja strony = skrót index.html. Zmienia się po każdej aktualizacji plików; przeglądarka wtedy sama się odświeża. */
function currentVersion() {
  try {
    const file = path.resolve(import.meta.dirname, "public", "index.html");
    return createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
  } catch {
    return "dev";
  }
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  startProcessErrorLogging();
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerOrderFileRoutes(app);
  registerBackupRoutes(app);
  registerShipmentFileRoutes(app);
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Panel-Autorzy", "Oskar Monasterski - Zielona Esencja");
    // Podstawowe zabezpieczenia przeglądarki: panel nie daje się osadzić na cudzej stronie, bez zgadywania typów plików.
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    next();
  });
  app.get("/api/version", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ version: currentVersion() });
  });
  // Konta: pole „kto” (who) w zapisach zawsze = imię zalogowanej osoby – nie da się podpisać za kogoś innego.
  if (ENV.loginMode)
    app.use("/api/trpc", async (req, _res, next) => {
      try {
        if (req.method === "POST" && req.body && typeof req.body === "object") {
          const u = await userFromSession(req);
          if (u) {
            const name = u.name || u.login || "";
            const fix = (o: unknown) => {
              const j = (o as { json?: Record<string, unknown> } | null)?.json;
              if (j && typeof j === "object" && typeof j.who === "string") j.who = name;
            };
            if ("json" in req.body) fix(req.body);
            else for (const v of Object.values(req.body)) fix(v);
          }
        }
      } catch {
        /* bez wpływu na zapytanie */
      }
      next();
    });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      // Do dziennika trafiają tylko prawdziwe awarie – nie komunikaty dla użytkownika (brak uprawnień, zły format itp.).
      onError({ error, path, req }) {
        if (error.code !== "INTERNAL_SERVER_ERROR") return;
        const d = describeError(error.cause ?? error);
        void logError("serwer", d.message, {
          detail: d.detail,
          page: `/api/trpc/${path ?? "?"}`,
          role: String(req.headers["x-panel-role"] ?? "") || null,
        });
      },
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  // Automatyczne pobieranie sprzedaży: konto, przy którym zapisano połączenie z Arkuszem Google
  // (na laptopie – konto zespołu; na serwerze – konto, które je wpisało).
  startSalesScheduler(async () => {
    const local = (await getUserByOpenId("local-team"))?.id;
    if (local) return local;
    const d = await getDb();
    return d
      ? ((await d.select({ userId: sheetsConfigs.userId }).from(sheetsConfigs).limit(1))[0]
          ?.userId ?? null)
      : null;
  });
  await ensureAdminAccount().catch(e => console.warn("[konta]", e));
  startReminderScheduler();
  startBackupScheduler();

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
