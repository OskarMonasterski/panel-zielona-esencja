import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";

/** Hasła: scrypt z losową solą. Zapis: scrypt$<sól>$<skrót>. */
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("base64url");
  const hash = scryptSync(password, salt, 64).toString("base64url");
  return `scrypt$${salt}$${hash}`;
}
export function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const a = Buffer.from(hash, "base64url");
  const b = scryptSync(password, salt, a.length);
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Zasady hasła – proste, ale bez „1234”. Zwraca komunikat błędu albo null. */
export function passwordProblem(p: string, login?: string) {
  if (p.length < 10) return "Hasło musi mieć co najmniej 10 znaków.";
  if (p.length > 200) return "Hasło jest za długie.";
  if (!/[a-ząćęłńóśźż]/i.test(p) || !/\d/.test(p))
    return "Hasło musi mieć litery i co najmniej jedną cyfrę.";
  if (login && p.toLowerCase().includes(login.toLowerCase()))
    return "Hasło nie może zawierać loginu.";
  if (/^(.)\1+$/.test(p)) return "Hasło nie może składać się z jednego powtórzonego znaku.";
  return null;
}
/** Hasło tymczasowe do przekazania osobie (bez mylących znaków 0/O, 1/l). */
export function tempPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(12);
  let s = "";
  for (let i = 0; i < 12; i++) s += abc[bytes[i] % abc.length];
  return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8) + "7";
}
/** Klucz sesji: losowy w ciasteczku, w bazie tylko skrót (wyciek bazy nie daje dostępu). */
export function newSessionToken() {
  return randomBytes(32).toString("base64url");
}
export function sessionId(token: string) {
  return createHash("sha256").update(token).digest("base64url");
}
export function normLogin(s: string) {
  return s.trim().toLowerCase().normalize("NFC");
}
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[k] = part.slice(i + 1).trim();
    }
  }
  return out;
}
/** Blokada po nieudanych próbach: od 5. błędu rośnie (1, 2, 4… min, maks. 60). */
export function lockMinutes(failed: number) {
  if (failed < 5) return 0;
  return Math.min(60, 2 ** (failed - 5));
}
