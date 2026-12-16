/** Ekran, gdy serwer nie przekazał zalogowanego użytkownika (panel za stroną narzędzi bez zalogowania). */
export function NoAccess() {
  return (
    <div className="login-screen">
      <div className="login-orb" />
      <section className="login-card">
        <span className="login-leaf">●</span>
        <div className="eyebrow">ZIELONA ESENCJA / PANEL</div>
        <h1>Brak dostępu.</h1>
        <p>Zaloguj się na stronie narzędzi Zielona Esencja i otwórz panel stamtąd.</p>
      </section>
    </div>
  );
}
