/** Jeden układ nazwy produktu w całym panelu: nazwa polska, pod nią nazwa niemiecka i EAN. */
export function ProductName({
  pl,
  de,
  ean,
  muted,
}: {
  pl: string | null | undefined;
  de?: string | null;
  ean?: string | null;
  muted?: boolean;
}) {
  const name = (pl ?? "").trim();
  return (
    <>
      <span className={`prod-name ${name ? "" : "muted"} ${muted ? "dim" : ""}`}>
        {name || "(bez nazwy)"}
      </span>
      <small className="prod-sub">
        {de ? (
          <span className="prod-de">{de}</span>
        ) : (
          <span className="prod-de missing">brak nazwy DE</span>
        )}
        {ean ? (
          <span className="prod-ean-inline">EAN {ean}</span>
        ) : (
          <span className="prod-ean-inline missing">brak EAN</span>
        )}
      </small>
    </>
  );
}
