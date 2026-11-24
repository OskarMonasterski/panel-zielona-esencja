import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle-sqlite",
  dialect: "sqlite",
  dbCredentials: { url: `file:${process.env.DATABASE_FILE ?? "./data/bok.db"}` },
});
