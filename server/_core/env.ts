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
};
