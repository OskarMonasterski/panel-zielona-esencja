import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ListMusic,
  Music,
  Pause,
  Play,
  Plus,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

/**
 * Mały odtwarzacz muzyki na górnym pasku. Pliki wybiera każdy sam ze swojego komputera –
 * zapisują się tylko w tej przeglądarce (IndexedDB), nie trafiają do panelu ani do innych osób.
 */
type Track = { id: string; name: string; blob: Blob };
const DB = "panel-muzyka",
  STORE = "utwory";

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function loadTracks(): Promise<Track[]> {
  const db = await openDb();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE).objectStore(STORE).getAll();
    q.onsuccess = () => res((q.result as Track[]).sort((a, b) => a.id.localeCompare(b.id)));
    q.onerror = () => rej(q.error);
  });
}
async function saveTrack(t: Track) {
  const db = await openDb();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(t);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}
async function deleteTrack(id: string) {
  const db = await openDb();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}
const pref = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};
const setPref = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* */
  }
};

export function MusicPlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
  const [volume, setVolume] = useState(() => Number(pref("musicVolume", "0.5")));
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(() => pref("musicLoop", "1") === "1");

  useEffect(() => {
    loadTracks()
      .then(setTracks)
      .catch(() => setTracks([]));
  }, []);
  useEffect(() => {
    if (audio.current) {
      audio.current.volume = volume;
      audio.current.muted = muted;
    }
    setPref("musicVolume", String(volume));
  }, [volume, muted]);
  useEffect(
    () => () => {
      audio.current?.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const playIndex = (i: number) => {
    const t = tracks[i];
    if (!t) return;
    if (!audio.current) audio.current = new Audio();
    const a = audio.current;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(t.blob);
    a.src = urlRef.current;
    a.volume = volume;
    a.muted = muted;
    a.onended = () => {
      const next = i + 1 < tracks.length ? i + 1 : loop ? 0 : -1;
      if (next >= 0) playIndex(next);
      else setPlaying(false);
    };
    a.play()
      .then(() => {
        setIdx(i);
        setPlaying(true);
      })
      .catch(() => toast.error("Nie udało się odtworzyć pliku"));
  };
  const toggle = () => {
    if (!tracks.length) {
      setOpen(true);
      return;
    }
    const a = audio.current;
    if (playing && a) {
      a.pause();
      setPlaying(false);
      return;
    }
    if (a && a.src) {
      a.play()
        .then(() => setPlaying(true))
        .catch(() => playIndex(idx));
    } else playIndex(idx);
  };
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    let added = 0;
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("audio/")) continue;
      if (f.size > 60 * 1024 * 1024) {
        toast.error(`${f.name}: plik większy niż 60 MB`);
        continue;
      }
      const t = {
        id: `${Date.now()}-${added}`,
        name: f.name.replace(/\.[^.]+$/, ""),
        blob: f as Blob,
      };
      await saveTrack(t).catch(() => toast.error("Nie udało się zapisać pliku w przeglądarce"));
      added++;
    }
    const list = await loadTracks();
    setTracks(list);
    if (added)
      toast.success(
        `Dodano ${added} ${added === 1 ? "utwór" : "utwory"} – zapisane tylko w tej przeglądarce`
      );
  };
  const remove = async (t: Track, i: number) => {
    if (i === idx && playing) {
      audio.current?.pause();
      setPlaying(false);
    }
    await deleteTrack(t.id);
    const list = await loadTracks();
    setTracks(list);
    if (idx >= list.length) setIdx(0);
  };
  const current = tracks[idx];

  return (
    <div
      className="music"
      onKeyDown={e => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <button
        className={`topbar-icon ${playing ? "music-on" : ""}`}
        onClick={toggle}
        aria-label={playing ? "Pauza" : "Odtwórz muzykę"}
        title={
          playing
            ? `Gra: ${current?.name ?? ""}`
            : tracks.length
              ? "Odtwórz muzykę"
              : "Muzyka – dodaj pliki"
        }
      >
        {playing ? <Pause size={17} /> : <Music size={17} />}
      </button>
      <button
        className="topbar-icon music-more"
        onClick={() => setOpen(v => !v)}
        aria-label="Lista utworów i głośność"
        title="Lista utworów"
      >
        <ListMusic size={15} />
      </button>
      {open && (
        <div className="music-menu">
          <div className="music-head">
            <b>Muzyka</b>
            <button className="sc-icon-btn" onClick={() => setOpen(false)} aria-label="Zamknij">
              <X size={14} />
            </button>
          </div>
          <div className="music-now">
            {current ? (
              <>
                <span className={`music-eq ${playing ? "on" : ""}`}>
                  <i />
                  <i />
                  <i />
                </span>
                <span className="music-title">{current.name}</span>
              </>
            ) : (
              <span className="muted">Brak utworów – dodaj pliki MP3 ze swojego komputera.</span>
            )}
          </div>
          <div className="music-ctrl">
            <button
              className="sc-icon-btn"
              onClick={toggle}
              aria-label={playing ? "Pauza" : "Odtwórz"}
            >
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button
              className="sc-icon-btn"
              disabled={tracks.length < 2}
              onClick={() => playIndex((idx + 1) % tracks.length)}
              aria-label="Następny utwór"
            >
              <SkipForward size={15} />
            </button>
            <button
              className="sc-icon-btn"
              onClick={() => setMuted(m => !m)}
              aria-label={muted ? "Włącz dźwięk" : "Wycisz"}
            >
              {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={e => {
                setVolume(Number(e.target.value));
                setMuted(false);
              }}
              aria-label="Głośność"
            />
          </div>
          <label className="sales-check music-loop">
            <input
              type="checkbox"
              checked={loop}
              onChange={e => {
                setLoop(e.target.checked);
                setPref("musicLoop", e.target.checked ? "1" : "0");
              }}
            />
            Zapętlaj listę
          </label>
          <ul className="music-list">
            {tracks.map((t, i) => (
              <li key={t.id} className={i === idx ? "on" : ""}>
                <button className="music-pick" onClick={() => playIndex(i)}>
                  {i === idx && playing ? <Pause size={12} /> : <Play size={12} />}
                  <span>{t.name}</span>
                </button>
                <button
                  className="sc-icon-btn"
                  onClick={() => remove(t, i)}
                  aria-label={`Usuń ${t.name}`}
                >
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
          <label className="sc-chip music-add">
            <Plus size={13} />
            Dodaj pliki z komputera
            <input
              type="file"
              accept="audio/*"
              multiple
              hidden
              onChange={e => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <p className="music-note">
            Pliki zostają tylko w tej przeglądarce – nie trafiają do panelu ani do innych osób.
          </p>
        </div>
      )}
    </div>
  );
}
