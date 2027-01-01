import { useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, X } from "lucide-react";
import { constants } from "../constants";
import { GameQuestion } from "./types";

const src = (url: string) => constants.baseImgUrl + url;

export const hasMedia = (q: GameQuestion) =>
  !!(q.image_url || q.audio_url || q.video_url);

const AudioClip = ({
  url,
  autoPlay,
  muted,
  stop,
}: {
  url: string;
  autoPlay: boolean;
  muted: boolean;
  stop: boolean;
}) => {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (autoPlay && !muted) ref.current?.play().catch(() => {});
  }, [url, autoPlay, muted]);
  useEffect(() => {
    if (stop) ref.current?.pause();
  }, [stop]);

  const toggle = () => {
    const audio = ref.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  return (
    <div className={`audio-clip ${playing ? "is-playing" : ""}`}>
      <audio
        ref={ref}
        src={src(url)}
        preload="auto"
        muted={muted}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) =>
          setProgress(
            (e.currentTarget.currentTime / (e.currentTarget.duration || 1)) * 100
          )
        }
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Apturēt skaņu" : "Atskaņot skaņu"}
      >
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <div className="audio-bars" aria-hidden>
        {Array.from({ length: 24 }, (_, i) => (
          <i
            key={i}
            data-done={(i / 24) * 100 < progress}
            style={{
              height: `${30 + 65 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))}%`,
              animationDelay: `${-i * 0.11}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
};

/**
 * Picture, sound and video of a question. The main screen plays sound by
 * itself; phones wait for a tap, so a room full of phones stays quiet.
 */
export const Media = ({
  question,
  autoPlay = false,
  muted = false,
  stop = false,
  zoom = false,
}: {
  question: GameQuestion;
  autoPlay?: boolean;
  muted?: boolean;
  stop?: boolean;
  zoom?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (stop) video.current?.pause();
  }, [stop]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  if (!hasMedia(question)) return null;
  return (
    <div className="media">
      {question.video_url && (
        <video
          ref={video}
          key={question.video_url}
          src={src(question.video_url)}
          autoPlay={autoPlay}
          muted={muted}
          controls={!autoPlay}
          playsInline
          preload="metadata"
        />
      )}
      {question.image_url &&
        (zoom ? (
          <button
            type="button"
            className="media-image"
            onClick={() => setOpen(true)}
            aria-label="Palielināt attēlu"
          >
            <img src={src(question.image_url)} alt="Jautājuma attēls" />
            <Maximize2 />
          </button>
        ) : (
          <img src={src(question.image_url)} alt="Jautājuma attēls" />
        ))}
      {question.audio_url && (
        <AudioClip
          key={question.audio_url}
          url={question.audio_url}
          autoPlay={autoPlay}
          muted={muted}
          stop={stop}
        />
      )}
      {open && question.image_url && (
        <div className="lightbox" onClick={() => setOpen(false)}>
          <img src={src(question.image_url)} alt="Jautājuma attēls" />
          <button type="button" aria-label="Aizvērt">
            <X />
          </button>
        </div>
      )}
    </div>
  );
};
