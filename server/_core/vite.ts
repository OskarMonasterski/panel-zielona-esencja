import express, { type Express } from "express";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";

export async function setupVite(app: Express, server: Server) {
  // Importy dynamiczne: wersja produkcyjna (paczka lokalna) nie potrzebuje Vite.
  const { createServer: createViteServer } = await import("vite");
  const viteConfig = (await import("../../vite.config")).default;
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(import.meta.dirname, "../..", "client", "index.html");

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(`src="/src/main.tsx"`, `src="/src/main.tsx?v=${nanoid()}"`);
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  const distPath =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  if (process.env.NODE_ENV !== "development") moveOldAssets(distPath);
  app.use(express.static(distPath));

  // fall through to index.html if the file doesn't exist
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}

/**
 * Po aktualizacji: pliki w public/assets, do których nie odwołuje się już index.html (stare wersje strony),
 * przenosimy do folderu „do-usuniecia” obok aplikacji. Niczego nie kasujemy – folder można usunąć ręcznie.
 */
export function moveOldAssets(publicDir: string) {
  try {
    const index = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
    const assets = path.join(publicDir, "assets");
    if (!fs.existsSync(assets)) return;
    const all = fs.readdirSync(assets);
    // Strona jest podzielona na kawałki (każda podstrona osobno), więc „w użyciu” jest wszystko, do czego
    // prowadzi index.html – także pośrednio, przez inne pliki JS/CSS.
    const used = new Set<string>();
    const queue = [index];
    while (queue.length) {
      const text = queue.pop()!;
      for (const f of all) {
        if (used.has(f) || !text.includes(f)) continue;
        used.add(f);
        if (/\.(js|css)$/.test(f)) queue.push(fs.readFileSync(path.join(assets, f), "utf8"));
      }
    }
    const old = all.filter(f => !used.has(f));
    // Bezpiecznik: gdyby index.html nie wskazywał żadnego pliku (np. uszkodzony), nic nie ruszamy.
    if (!old.length || old.length === fs.readdirSync(assets).length) return;
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(publicDir, "..", "do-usuniecia", `stare-pliki-strony-${day}`);
    fs.mkdirSync(target, { recursive: true });
    for (const f of old) fs.renameSync(path.join(assets, f), path.join(target, f));
    console.log(`[porządki] Przeniesiono ${old.length} starych plików strony do ${target}`);
  } catch (e) {
    console.warn("[porządki] Nie udało się przenieść starych plików strony:", e);
  }
}
