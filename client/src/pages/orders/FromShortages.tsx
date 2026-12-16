import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { CatPair } from "@/pages/Sales";
import { Ban, Filter, Loader2, Search, Sparkles, X } from "lucide-react";
import { fmt } from "./shared";

/** Okno „Z braków”: propozycja pozycji z modułu Sprzedaż (Zamówić do magazynu, w tym część na FBA). */
export function FromShortagesDialog({
  existingProductIds,
  onAdd,
  onClose,
  busy,
}: {
  existingProductIds: number[];
  onAdd: (lines: Array<{ productId: number; qtyFba: number; qtyFbm: number }>) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const [round, setRound] = useState(true);
  const q = trpc.orders.suggestFromShortages.useQuery({ round });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [edit, setEdit] = useState<Record<string, { fba: number; fbm: number }>>({});
  const rows = q.data ?? [];
  useEffect(() => {
    const c: Record<string, boolean> = {};
    for (const r of rows)
      c[r.ean] = !!r.productId && !r.orderBlocked && !existingProductIds.includes(r.productId);
    setChecked(c);
    setEdit({});
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const val = (r: (typeof rows)[number]) => edit[r.ean] ?? { fba: r.qtyFba, fbm: r.qtyFbm };
  const selected = rows.filter(r => checked[r.ean] && r.productId);
  // Filtr: zawęża listę; zaznaczanie w nagłówku dotyczy tylko tego, co widać.
  const [text, setText] = useState("");
  const [fOpen, setFOpen] = useState(false);
  const [cats, setCats] = useState<string[]>([]);
  const [catBy, setCatBy] = useState<"any" | "fba" | "fbm">("any");
  const [hideBlocked, setHideBlocked] = useState(false);
  const [onlyFba, setOnlyFba] = useState(false);
  const [hideInOrder, setHideInOrder] = useState(false);
  const activeFilters = cats.length + Number(hideBlocked) + Number(onlyFba) + Number(hideInOrder);
  const visible = rows.filter(r => {
    if (
      text.trim() &&
      !r.namePl.toLocaleLowerCase("pl-PL").includes(text.trim().toLocaleLowerCase("pl-PL")) &&
      !r.ean.includes(text.trim())
    )
      return false;
    if (cats.length) {
      const c =
        catBy === "fba"
          ? [r.catFba ?? "–"]
          : catBy === "fbm"
            ? [r.catFbm ?? "–"]
            : [r.catFba ?? "–", r.catFbm ?? "–"];
      if (!c.some(x => cats.includes(x))) return false;
    }
    if (hideBlocked && r.orderBlocked) return false;
    if (onlyFba && !(r.qtyFba > 0)) return false;
    if (hideInOrder && r.productId && existingProductIds.includes(r.productId)) return false;
    return true;
  });
  const selVisible = visible.filter(r => r.productId);
  const allOn = selVisible.length > 0 && selVisible.every(r => checked[r.ean]);
  const toggleVisible = (on: boolean) =>
    setChecked(c => {
      const n = { ...c };
      for (const r of selVisible) n[r.ean] = on;
      return n;
    });
  const toggleCat = (k: string) =>
    setCats(cs => (cs.includes(k) ? cs.filter(x => x !== k) : [...cs, k]));
  const totals = useMemo(
    () =>
      selected.reduce((s, r) => ({ fba: s.fba + val(r).fba, fbm: s.fbm + val(r).fbm }), {
        fba: 0,
        fbm: 0,
      }),
    [selected, edit]
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const setQty = (r: (typeof rows)[number], k: "fba" | "fbm", v: string) => {
    const n = Math.max(0, Math.round(Number(v.replace(",", ".")) || 0));
    setEdit(e => ({ ...e, [r.ean]: { ...val(r), [k]: n } }));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card xwide"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Pozycje z braków"
      >
        <header>
          <h3>
            <Sparkles size={17} /> Pozycje z braków
          </h3>
          <button className="sc-icon-btn" onClick={onClose} aria-label="Zamknij okno">
            <X size={16} />
          </button>
        </header>
        <p className="sc-muted small">
          Propozycja z modułu Sprzedaż: ilość do zrobienia to „Zamówić do magazynu” (obejmuje też
          to, co trzeba wysłać na FBA). Część na FBA = „Wysłać na FBA”, reszta na FBM. Produkty,
          które tylko trzeba wysłać ze stanu, tu się nie pojawiają. Ilości możesz poprawić przed
          dodaniem.
        </p>
        <div className="fs-toolbar">
          <div className="sales-search">
            <Search size={14} />
            <input
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Szukaj produktu lub EAN…"
            />
          </div>
          <div className="fs-filter-wrap">
            <button
              className={`sc-chip ${activeFilters ? "on" : ""}`}
              onClick={() => setFOpen(v => !v)}
            >
              <Filter size={13} />
              Filtr{activeFilters ? ` (${activeFilters})` : ""}
            </button>
            {fOpen && (
              <div className="fs-filter">
                <b>Kategoria sprzedaży</b>
                <div className="fs-cats">
                  {["A", "B", "C", "D", "–"].map(k => (
                    <label key={k} className={`fs-cat ${cats.includes(k) ? "on" : ""}`}>
                      <input
                        type="checkbox"
                        checked={cats.includes(k)}
                        onChange={() => toggleCat(k)}
                      />
                      {k === "–" ? "bez kat." : k}
                    </label>
                  ))}
                </div>
                <div className="seg small fs-by">
                  <button className={catBy === "any" ? "on" : ""} onClick={() => setCatBy("any")}>
                    FBA lub FBM
                  </button>
                  <button className={catBy === "fba" ? "on" : ""} onClick={() => setCatBy("fba")}>
                    tylko FBA
                  </button>
                  <button className={catBy === "fbm" ? "on" : ""} onClick={() => setCatBy("fbm")}>
                    tylko FBM
                  </button>
                </div>
                <b>Pokaż</b>
                <label className="fs-opt">
                  <input
                    type="checkbox"
                    checked={hideBlocked}
                    onChange={e => setHideBlocked(e.target.checked)}
                  />
                  Ukryj produkty „Nie zamawiamy”
                </label>
                <label className="fs-opt">
                  <input
                    type="checkbox"
                    checked={onlyFba}
                    onChange={e => setOnlyFba(e.target.checked)}
                  />
                  Tylko z ilością na FBA
                </label>
                <label className="fs-opt">
                  <input
                    type="checkbox"
                    checked={hideInOrder}
                    onChange={e => setHideInOrder(e.target.checked)}
                  />
                  Ukryj te, które już są w zamówieniu
                </label>
                <div className="pc-actions">
                  <button
                    className="link-btn"
                    onClick={() => {
                      setCats([]);
                      setCatBy("any");
                      setHideBlocked(false);
                      setOnlyFba(false);
                      setHideInOrder(false);
                    }}
                  >
                    wyczyść filtr
                  </button>
                  <button className="button primary small" onClick={() => setFOpen(false)}>
                    Gotowe
                  </button>
                </div>
              </div>
            )}
          </div>
          <span className="fs-count">
            Widać {visible.length} z {rows.length} · zaznaczonych {selected.length}
          </span>
          <button className="sc-chip tiny" onClick={() => toggleVisible(!allOn)}>
            {allOn ? "Odznacz widoczne" : "Zaznacz widoczne"}
          </button>
        </div>
        <label className="sales-check round-toggle">
          <input type="checkbox" checked={round} onChange={e => setRound(e.target.checked)} />
          Zaokrąglaj w górę do pełnych dziesiątek (np. 1847 → 1850)
        </label>
        {q.isLoading ? (
          <div className="sc-muted">
            <Loader2 className="spin" size={16} /> Liczenie…
          </div>
        ) : !rows.length ? (
          <div className="sc-empty">Brak produktów do zamówienia według danych sprzedaży.</div>
        ) : (
          <div className="import-preview tall">
            <table className="sc-table compact fs-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      checked={allOn}
                      onChange={e => toggleVisible(e.target.checked)}
                      aria-label="Zaznacz lub odznacz widoczne"
                      title="Zaznacz / odznacz wszystkie widoczne"
                    />
                  </th>
                  <th>Kategoria</th>
                  <th>Produkt</th>
                  <th className="num">Na FBA</th>
                  <th className="num">Na FBM</th>
                  <th className="num">Razem</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(r => {
                  const v = val(r);
                  const inOrder = !!r.productId && existingProductIds.includes(r.productId);
                  return (
                    <tr key={r.ean} className={checked[r.ean] ? "" : "off"}>
                      <td>
                        <input
                          type="checkbox"
                          disabled={!r.productId}
                          checked={!!checked[r.ean]}
                          onChange={e => setChecked(c => ({ ...c, [r.ean]: e.target.checked }))}
                          aria-label={`Dodaj ${r.namePl}`}
                        />
                      </td>
                      <td className="cats">
                        <CatPair fba={r.catFba} fbm={r.catFbm} />
                      </td>
                      <td>
                        <span className="prod-name">{r.namePl}</span>
                        {!r.productId && (
                          <small className="warn-txt">
                            brak w Menedżerze produktów – nie da się dodać
                          </small>
                        )}
                        {r.orderBlocked && (
                          <span className="block-chip">
                            <Ban size={11} />
                            Nie zamawiamy{r.orderBlockReason ? `: ${r.orderBlockReason}` : ""}
                          </span>
                        )}
                        {inOrder && <small className="muted">już jest w tym zamówieniu</small>}
                      </td>
                      <td className="num">
                        <input
                          className="qty-input"
                          inputMode="numeric"
                          value={v.fba}
                          onChange={e => setQty(r, "fba", e.target.value)}
                          aria-label="Ilość na FBA"
                        />
                      </td>
                      <td className="num">
                        <input
                          className="qty-input"
                          inputMode="numeric"
                          value={v.fbm}
                          onChange={e => setQty(r, "fbm", e.target.value)}
                          aria-label="Ilość na FBM"
                        />
                      </td>
                      <td className="num strong">{fmt(v.fba + v.fbm)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="pc-actions">
          <span className="pf-optional">
            Zaznaczone: <b>{selected.length}</b> · FBA {fmt(totals.fba)} + FBM {fmt(totals.fbm)} ={" "}
            <b>{fmt(totals.fba + totals.fbm)} szt.</b>
          </span>
          <button className="sc-chip" onClick={onClose}>
            Anuluj
          </button>
          <button
            className="button primary small"
            disabled={!selected.length || busy}
            onClick={() => {
              const lines = selected
                .map(r => ({ productId: r.productId!, qtyFba: val(r).fba, qtyFbm: val(r).fbm }))
                .filter(l => l.qtyFba + l.qtyFbm > 0);
              if (!lines.length) {
                toast.error("Wszystkie zaznaczone mają ilość 0");
                return;
              }
              onAdd(lines);
            }}
          >
            Dodaj {selected.length} pozycji
          </button>
        </div>
      </div>
    </div>
  );
}
