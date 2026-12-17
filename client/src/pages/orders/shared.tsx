import { useEffect, useState } from "react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, HelpCircle, UserRound } from "lucide-react";

type Out = inferRouterOutputs<AppRouter>["orders"];
export type OrderSummary = Out["list"][number];
export type OrderDetail = Out["get"];
export type OrderLine = OrderDetail["lines"][number];
export type Progress = OrderSummary["progress"];

export const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : n.toLocaleString("pl-PL", { maximumFractionDigits: d });
export const fmtDate = (d: Date | string | null | undefined, time = false) =>
  d
    ? new Date(d).toLocaleString(
        "pl-PL",
        time
          ? {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }
          : { day: "2-digit", month: "2-digit", year: "numeric" }
      )
    : "—";
export const STAGE_ORDER = [
  "do_produkcji",
  "w_produkcji",
  "wyprodukowane",
  "do_magazynu",
  "przyjete",
  "spakowane",
  "wyslane",
] as const;
export const STAGE_LABEL: Record<string, string> = {
  szkic: "Szkic",
  do_produkcji: "U produkcji",
  w_produkcji: "W produkcji",
  wyprodukowane: "Wyprodukowane",
  do_magazynu: "Wysłane na magazyn",
  przyjete: "Przyjęte na magazynie",
  spakowane: "Spakowane",
  wyslane: "Wysłane",
};

export function StageChip({ stage }: { stage: string }) {
  return <span className={`stage-chip st-${stage}`}>{STAGE_LABEL[stage] ?? stage}</span>;
}

/** Pasek: wyprodukowane · możliwe z obecnego surowca · brak surowca · stan surowca nieznany. */
export function ProgressBar({ p, big }: { p: Progress; big?: boolean }) {
  const title = `Wyprodukowano ${fmt(p.produced)} z ${fmt(p.total)} szt. (${fmt(p.producedPct, 1)}%) · z obecnego surowca można zrobić jeszcze ${fmt(p.possible)} szt. (${fmt(p.possiblePct, 1)}%) · brakuje surowca na ${fmt(p.missing)} szt. · bez danych o surowcu ${fmt(p.unknown)} szt.`;
  return (
    <div className={`ord-progress ${big ? "big" : ""}`} title={title}>
      <div className="ord-bar">
        <i className="seg-done" style={{ width: `${p.producedPct}%` }} />
        <i className="seg-possible" style={{ width: `${p.possiblePct}%` }} />
        <i className="seg-missing" style={{ width: `${p.missingPct}%` }} />
        <i className="seg-unknown" style={{ width: `${p.unknownPct}%` }} />
      </div>
      <div className="ord-progress-txt">
        <span className="t-done">
          <b>{fmt(p.producedPct)}%</b> gotowe
        </span>
        <span className="t-possible">+{fmt(p.possiblePct)}% da się zrobić z surowca</span>
        {p.missingPct > 0 && <span className="t-missing">{fmt(p.missingPct)}% brak surowca</span>}
        {p.unknownPct > 0 && (
          <span className="t-unknown">{fmt(p.unknownPct)}% bez stanu surowca</span>
        )}
      </div>
    </div>
  );
}

export function ProgressLegend() {
  return (
    <div className="ord-legend">
      <span>
        <i className="seg-done" />
        wyprodukowane
      </span>
      <span>
        <i className="seg-possible" />
        da się zrobić z obecnego surowca
      </span>
      <span>
        <i className="seg-missing" />
        brakuje surowca
      </span>
      <span>
        <i className="seg-unknown" />
        stan surowca niewpisany / brak wagi
      </span>
    </div>
  );
}

/** Informacja o surowcu dla pozycji – tylko informacja, nic nie blokuje i pozycja się nie dzieli. */
export function RawInfo({
  line,
}: {
  line: Pick<OrderLine, "alloc" | "raw" | "total" | "producedQty">;
}) {
  const a = line.alloc;
  if (!a) return <span className="muted">—</span>;
  if (a.status === "done")
    return (
      <span className="raw-info ok">
        <Check size={12} />
        wykonane
      </span>
    );
  if (a.status === "unknown")
    return (
      <span className="raw-info unknown">
        <HelpCircle size={12} />
        {a.reason === "noWeight"
          ? "brak wagi produktu"
          : a.reason === "noRaw"
            ? "brak przypisanego surowca"
            : "stan surowca niewpisany"}
        {a.needKg != null && <small>potrzeba {fmt(a.needKg, 1)} kg</small>}
      </span>
    );
  if (a.status === "problem")
    return (
      <span className="raw-info bad">
        <AlertTriangle size={12} />
        brak surowca – zgłosiła produkcja
        <small>
          {a.possible ? `da się zrobić ${fmt(a.possible)} z ${fmt(a.remaining)} szt. · ` : ""}
          {a.missingKg != null ? `brakuje ok. ${fmt(a.missingKg, 1)} kg` : ""}
        </small>
      </span>
    );
  if (a.status === "ok")
    return (
      <span className="raw-info ok">
        <Check size={12} />
        surowca wystarczy<small>potrzeba {fmt(a.needKg, 1)} kg</small>
      </span>
    );
  return (
    <span className={`raw-info ${a.status === "none" ? "bad" : "warn"}`}>
      <AlertTriangle size={12} />
      {a.status === "none"
        ? "brak surowca"
        : `starczy na ${fmt(a.possible)} z ${fmt(a.remaining)} szt.`}
      <small>
        brakuje {fmt(a.missingKg, 1)} kg
        {line.raw?.stockKg != null ? ` · na stanie ${fmt(line.raw.stockKg, 1)} kg` : ""}
      </small>
    </span>
  );
}

/** „Podpisujesz się jako” – imię zapamiętane w tej przeglądarce i podpowiadane w polach „kto”. */
export function usePanelName() {
  const read = () => {
    try {
      return localStorage.getItem("panelName") ?? "";
    } catch {
      return "";
    }
  };
  const [name, setName] = useState(read);
  useEffect(() => {
    const h = () => setName(read());
    window.addEventListener("panel-name", h);
    return () => window.removeEventListener("panel-name", h);
  }, []);
  const save = (v: string) => {
    try {
      localStorage.setItem("panelName", v);
    } catch {
      /* */
    }
    window.dispatchEvent(new Event("panel-name"));
  };
  return [name, save] as const;
}

export function NamesDatalist() {
  const q = trpc.orders.names.useQuery();
  return (
    <datalist id="panel-names">
      {(q.data ?? []).map(n => (
        <option key={n} value={n} />
      ))}
    </datalist>
  );
}

export function SignedAs() {
  const me = trpc.auth.me.useQuery(undefined, { staleTime: 60_000 });
  if (me.data?.mode === "login" && me.data.user)
    return (
      <span
        className="signed-as ok static"
        title="Imię z Twojego konta – zapisuje się przy Twoich działaniach"
      >
        <CheckCircle2 size={14} />
        Zalogowany: <b>{me.data.user.name}</b>
      </span>
    );
  return <SignedAsLocal />;
}
function SignedAsLocal() {
  const [name, save] = usePanelName();
  const [val, setVal] = useState(name);
  const [flash, setFlash] = useState(false);
  useEffect(() => setVal(name), [name]);
  useEffect(() => {
    const h = () => {
      setFlash(true);
      document.getElementById("signed-as-input")?.focus();
      setTimeout(() => setFlash(false), 2500);
    };
    window.addEventListener("panel-name-needed", h);
    return () => window.removeEventListener("panel-name-needed", h);
  }, []);
  const commit = () => {
    const v = val.trim();
    if (v === name) return;
    save(v);
    if (v)
      toast.success(`Zapisano – podpisujesz się jako ${v}`, {
        description: "To imię zapisze się przy Twoich działaniach (wykonanie, MM, notatki, listy).",
      });
  };
  return (
    <label
      className={`signed-as ${name ? "ok" : "empty"} ${flash ? "flash" : ""}`}
      title="Imię zapisuje się przy Twoich działaniach (kto wykonał, spakował, zrobił MM, napisał notatkę). Pamiętane w tej przeglądarce."
    >
      {name ? <CheckCircle2 size={14} /> : <UserRound size={14} />}
      {name ? "Podpisujesz się jako" : "Wpisz swoje imię"}
      <input
        id="signed-as-input"
        list="panel-names"
        value={val}
        placeholder="imię"
        onChange={e => setVal(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
    </label>
  );
}

/** Zwraca imię albo – gdy puste – podświetla pole „Podpisujesz się jako” i pokazuje komunikat. */
export function useRequireName() {
  const [name] = usePanelName();
  return () => {
    if (name.trim()) return name.trim();
    // Okienko „Kto to robi?” (NamePrompt) – tylko na laptopie; na serwerze imię jest z konta.
    window.dispatchEvent(new Event("panel-name-needed"));
    return null;
  };
}

export function downloadCsv(name: string, rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + rows.map(r => r.map(esc).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
