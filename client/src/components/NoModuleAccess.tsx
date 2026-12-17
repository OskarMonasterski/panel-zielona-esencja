import { Lock } from "lucide-react";
import { Link } from "wouter";

/** Moduł otwarty przez dział bez dostępu (np. link z zakładek albo wpisany adres). */
export function NoModuleAccess({
  module,
  customer = true,
}: {
  module: string;
  customer?: boolean;
}) {
  return (
    <main className="sales-page">
      <div className="no-access-card">
        <Lock size={22} />
        <h1>{module} – brak dostępu</h1>
        <p>
          {customer
            ? "W tym module są dane klientów (imiona, adresy, treść wiadomości). Widzi je tylko Biuro."
            : "Ten moduł nie należy do Twojego działu, więc jest ukryty w menu."}{" "}
          Jeśli potrzebujesz dostępu, poproś administratora.
        </p>
        <Link href="/" className="button primary small">
          Wróć na Pulpit
        </Link>
      </div>
    </main>
  );
}
