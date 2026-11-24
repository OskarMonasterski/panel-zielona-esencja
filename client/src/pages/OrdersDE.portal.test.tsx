// @vitest-environment jsdom
import React, { act } from "react";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ProductPicker } from "./OrdersDE";

const catalog = [{
  id: 1,
  category: "single" as const,
  eanSku: "EAN-001",
  namePl: "Pestki dyni 1 kg",
  nameDe: "Kürbiskerne 1 kg",
  packagingWeight: "1 kg",
  sheetRow: 2,
}];

const draft = {
  productSku: "",
  productName: "",
  productNameDe: "",
  packagingWeight: "",
  quantity: 1,
  status: "Dostępny",
  warehouseNotes: "",
  amazonTitleDe: "",
};

describe("ProductPicker portal", () => {
  let root: ReturnType<typeof createRoot> | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    document.body.querySelectorAll(".fba-autocomplete-menu").forEach(menu => menu.remove());
  });

  it("renders an opened menu in document.body outside the clipping wrapper", async () => {
    host = document.createElement("div");
    host.style.height = "24px";
    host.style.overflow = "auto";
    document.body.appendChild(host);
    root = createRoot(host);

    await act(async () => {
      root?.render(<ProductPicker catalog={catalog} draft={draft} onPick={() => undefined} />);
    });
    const input = host.querySelector("input");
    expect(input).not.toBeNull();

    await act(async () => {
      input?.focus();
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    const menu = document.body.querySelector(".fba-autocomplete-menu");
    expect(menu).not.toBeNull();
    expect(host.querySelector(".fba-autocomplete-menu")).toBeNull();
    expect(menu?.parentElement).toBe(document.body);
    expect(menu?.getAttribute("role")).toBe("listbox");
    expect((menu as HTMLElement).style.position).toBe("fixed");
    expect((menu as HTMLElement).style.zIndex).toBe("9999");
    expect(host.getBoundingClientRect().height).toBe(0);
  });
});

export {};
