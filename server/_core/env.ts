/** Ustawienia serwera z zmiennych środowiskowych (plik .bat lokalnie, konfiguracja serwera po przeprowadzce). */
export const ENV = {
  /** Hasło do szyfrowania kluczy w bazie (np. klucz Google). Lokalnie może być puste – wtedy hasło domyślne. */
  cookieSecret: process.env.JWT_SECRET ?? "",
  isProduction: process.env.NODE_ENV === "production",
  /**
   * Logowanie przez serwer pośredniczący (np. strona startowa narzędzi): nazwa nagłówka z loginem użytkownika,
   * np. „x-forwarded-user”. Ustawiać TYLKO gdy panel stoi za takim serwerem – nagłówek musi pochodzić od niego.
   */
  authUserHeader: (process.env.AUTH_USER_HEADER ?? "").toLowerCase(),
  /**
   * Logowanie kontami panelu (login + hasło). Włączać na serwerze: PANEL_LOGIN=1.
   * Na laptopie wyłączone – panel działa jak dotąd, bez logowania.
   */
  loginMode: ["1", "true", "tak"].includes((process.env.PANEL_LOGIN ?? "").toLowerCase()),
  /** Ciasteczko sesji tylko przez HTTPS (na serwerze domyślnie tak; COOKIE_SECURE=0 tylko do testów bez HTTPS). */
  cookieSecure: (process.env.COOKIE_SECURE ?? "1") !== "0",
  /** Pierwsze konto administratora – tworzone przy starcie, gdy w bazie nie ma jeszcze żadnego konta. */
  adminLogin: process.env.PANEL_ADMIN_LOGIN ?? "",
  adminPassword: process.env.PANEL_ADMIN_PASSWORD ?? "",
  adminName: process.env.PANEL_ADMIN_NAME ?? "",
  /** Ile dni trwa sesja bez ponownego logowania. */
  sessionDays: Math.max(1, Math.min(90, Number(process.env.SESSION_DAYS ?? 30) || 30)),
};
