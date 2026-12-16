/** Szary zarys wczytywanej tabeli/listy zamiast napisu „Wczytywanie…”. */
export function Skeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skel" aria-label="Wczytywanie" role="status">
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}
