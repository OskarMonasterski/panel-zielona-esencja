PANEL OPERACYJNY ZIELONA ESENCJA – KOD ŹRÓDŁOWY
Autor: Oskar Monasterski · © Zielona Esencja – wszelkie prawa zastrzeżone.

Zawartość: pełny kod panelu razem z historią zmian (folder .git).
Bez: node_modules, bazy danych (data), plików zbudowanych (dist) – te odtwarza się poleceniami niżej.

Technologia: React 19 + Vite (strona), Node.js + Express + tRPC (serwer), SQLite (baza lokalna, Drizzle ORM).

Jak zbudować (na komputerze z Node.js 22 i pnpm):
  pnpm install
  pnpm exec tsc --noEmit                (sprawdzenie typów)
  pnpm exec vitest run                  (testy)
  pnpm exec vite build                  (strona → dist/public)
  pnpm exec esbuild server/_core/index.ts --platform=node --bundle --format=esm --target=node22 --outfile=server.mjs --external:vite --external:'*/vite.config' --external:@libsql/client --external:libsql
Gotowy panel = server.mjs + dist/public (jako public) + drizzle-sqlite → do folderu Panel BOK\app.

Tryb deweloperski: NODE_ENV=development PORT=3000 pnpm exec tsx server/_core/index.ts
Ważne pliki: drizzle/schema.ts (tabele), server/*.ts (logika), client/src/pages (ekrany), client/src/changelog.ts (Co nowego).
