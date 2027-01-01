import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Maximize, Play } from "lucide-react";
import { Stage } from "../../../game/Stage";
import { useAutopilot, useHost } from "../../../game/useHost";

/** The main screen for the audience: open it on a TV or projector. */
export const Screen = () => {
  const { instanceId } = useParams();
  const api = useHost(instanceId!);
  // The control page goes first; this one steps in if that page sleeps.
  useAutopilot(api, 400);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const ask = () => {
      if (document.visibilityState === "visible")
        navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      lock?.release().catch(() => {});
    };
  }, [started]);

  const fullscreen = () => document.documentElement.requestFullscreen?.().catch(() => {});

  return (
    <div className="screen">
      {/* Browsers only play sound after a click, so nothing starts before it. */}
      {started && api.host && <Stage host={api.host} />}
      {!started && (
        <button
          className="screen-start"
          onClick={() => {
            fullscreen();
            setStarted(true);
          }}
        >
          <Play fill="currentColor" />
          Sākt ekrānu
          <small>Ieslēdz skaņu un pilnekrānu</small>
        </button>
      )}
      {started && (
        <button className="screen-full" onClick={fullscreen} aria-label="Pilnekrāns">
          <Maximize />
        </button>
      )}
      {!api.online && <p className="pl-banner">Nav savienojuma. Mēģinām vēlreiz…</p>}
    </div>
  );
};
