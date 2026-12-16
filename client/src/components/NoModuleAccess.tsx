import { Lock } from "lucide-react";
import { Link } from "wouter";

/** Moduł z danymi klientów otwarty przez dział bez dostępu. */
export function NoModuleAccess({ module }: { module: string }) {
  return <main className="sales-page"><div className="no-access-card">
    <Lock size={22} />
    <h1>{module} – brak dostępu</h1>
    <p>W tym module są dane klientów (imiona, adresy, treść wiadomości). Widzi je tylko Biuro. Jeśli potrzebujesz dostępu, poproś administratora.</p>
    <Link href="/" className="button primary small">Wróć na Pulpit</Link>
  </div></main>;
}
