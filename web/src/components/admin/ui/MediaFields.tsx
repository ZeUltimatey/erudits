import { useEffect, useState } from "react";
import { Film, Image as ImageIcon, Music, Trash2, Upload } from "lucide-react";
import { constants } from "../../../constants";

export type MediaKind = "image" | "audio" | "video";
/** A new file to upload, or null to take the current one off. */
export type MediaChanges = Partial<Record<MediaKind, File | null>>;

const KINDS: { kind: MediaKind; label: string; accept: string; maxMb: number; icon: JSX.Element }[] = [
  { kind: "image", label: "Attēls", accept: ".jpg,.jpeg,.png,.webp,.gif", maxMb: 100, icon: <ImageIcon /> },
  { kind: "audio", label: "Skaņa", accept: ".mp3,.m4a,.aac,.ogg,.wav", maxMb: 100, icon: <Music /> },
  { kind: "video", label: "Video", accept: ".mp4,.m4v,.webm,.mov", maxMb: 100, icon: <Film /> },
];

export const MediaFields = ({
  urls,
  changes,
  onChange,
  onError,
}: {
  urls: Record<MediaKind, string | null | undefined>;
  changes: MediaChanges;
  onChange: (changes: MediaChanges) => void;
  onError: (message: string) => void;
}) => (
  <div className="media-fields">
    {KINDS.map(({ kind, label, accept, maxMb, icon }) => (
      <MediaField
        key={kind}
        {...{ kind, label, accept, icon }}
        url={changes[kind] === null ? null : urls[kind]}
        file={changes[kind] ?? undefined}
        onPick={(file) => {
          // Cloudflare refuses anything over 104 857 600 bytes, and the request is a bit bigger than the file.
          if (file && file.size > maxMb * 1_000_000) {
            onError(`${label}: fails ir par lielu (līdz ${maxMb} MB).`);
            return;
          }
          onChange({ ...changes, [kind]: file });
        }}
      />
    ))}
  </div>
);

/** The address of a picked file, or of the one already saved. */
export const useMediaSource = (url?: string | null, file?: File) => {
  const [local, setLocal] = useState<string>();
  useEffect(() => {
    if (!file) return setLocal(undefined);
    const created = URL.createObjectURL(file);
    setLocal(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return local ?? (url ? constants.baseImgUrl + url : undefined);
};

const MediaField = ({
  kind, label, accept, icon, url, file, onPick,
}: {
  kind: MediaKind; label: string; accept: string; icon: JSX.Element; url?: string | null; file?: File; onPick: (file: File | null) => void;
}) => {
  const src = useMediaSource(url, file);

  return (
    <div className="media-field" data-filled={!!src}>
      <p>{icon} {label}</p>
      {src && kind === "image" && <img src={src} alt="" />}
      {src && kind === "audio" && <audio src={src} controls preload="metadata" />}
      {src && kind === "video" && <video src={src} controls preload="metadata" playsInline />}
      <div>
        <label className="chip">
          <Upload /> {src ? "Mainīt" : "Pievienot"}
          <input
            type="file"
            accept={accept}
            onChange={(e) => {
              if (e.target.files?.[0]) onPick(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        {src && (
          <button type="button" className="chip" onClick={() => onPick(null)} aria-label={`Noņemt: ${label}`}><Trash2 /></button>
        )}
      </div>
    </div>
  );
};

/** Uploads the changes of a saved question. Says what was saved and what went wrong. */
export const saveMedia = async (questionId: string, changes: MediaChanges) => {
  const urls: Record<string, string | null> = {};
  for (const [kind, file] of Object.entries(changes)) {
    const body = new FormData();
    if (file) body.append(kind, file);
    const response = await fetch(`${constants.baseApiUrl}/question-media/${questionId}/${kind}`, {
      method: file ? "POST" : "DELETE",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${localStorage.getItem(constants.localStorage.TOKEN)}`,
      },
      body: file ? body : undefined,
    }).catch(() => null);
    if (!response?.ok) {
      const error = `Neizdevās saglabāt failu${file ? ` ${file.name}` : ""}. Pārbaudi faila veidu un izmēru.`;
      return { urls, error };
    }
    urls[`${kind}_url`] = file ? (await response.json())[`${kind}_url`] : null;
  }
  return { urls, error: null };
};
