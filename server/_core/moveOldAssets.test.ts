import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { moveOldAssets } from "./vite";

describe("moveOldAssets", () => {
  it("zostawia pliki, do których prowadzi index.html także pośrednio (podstrony), resztę przenosi", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "assets-"));
    const pub = path.join(root, "public");
    const a = path.join(pub, "assets");
    fs.mkdirSync(a, { recursive: true });
    fs.writeFileSync(path.join(pub, "index.html"), '<script src="/assets/index-new.js"></script>');
    fs.writeFileSync(path.join(a, "index-new.js"), 'import("./Sales-1.js")');
    fs.writeFileSync(path.join(a, "Sales-1.js"), 'import "./ProductInfo-2.js"');
    fs.writeFileSync(path.join(a, "ProductInfo-2.js"), "");
    fs.writeFileSync(path.join(a, "index-old.js"), "");
    moveOldAssets(pub);
    expect(fs.readdirSync(a).sort()).toEqual(["ProductInfo-2.js", "Sales-1.js", "index-new.js"]);
    const moved = fs.readdirSync(path.join(root, "do-usuniecia"));
    expect(fs.readdirSync(path.join(root, "do-usuniecia", moved[0]))).toEqual(["index-old.js"]);
  });
});
