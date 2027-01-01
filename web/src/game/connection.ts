import { useEffect, useRef } from "react";
import echo from "../useEcho";

// A phone that slept this long may hold a dead connection without knowing it.
const RECONNECT_AFTER_HIDDEN_MS = 10_000;

/**
 * Listens for live updates. `refresh` runs after every (re)connect, when the
 * page is opened again after a pause, and now and then just in case: updates
 * sent while a device was offline or asleep are gone.
 */
export const useLiveGame = (
  channels: Record<string, Record<string, (data: any) => void>> | null,
  refresh: () => void,
  pollMs: number
) => {
  const handlers = useRef(channels);
  handlers.current = channels;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const names = channels ? Object.keys(channels).join(",") : "";

  useEffect(() => {
    if (!names) return;
    const list = names.split(",");
    list.forEach((name) => {
      const channel = echo.private(name);
      channel.subscribed(() => refreshRef.current());
      Object.keys(handlers.current![name]).forEach((event) =>
        channel.listen(event, (data: any) =>
          handlers.current?.[name]?.[event]?.(data)
        )
      );
    });

    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > RECONNECT_AFTER_HIDDEN_MS) {
        echo.connector.pusher.disconnect();
        echo.connector.pusher.connect();
      }
      hiddenAt = 0;
      refreshRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    refreshRef.current();
    const poll = setInterval(() => refreshRef.current(), pollMs);

    return () => {
      list.forEach((name) => echo.leave(name));
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(poll);
    };
  }, [names, pollMs]);
};
