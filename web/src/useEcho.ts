import Echo from "laravel-echo";
import Pusher from "pusher-js";
import { constants } from "./constants";
import { playerHeaders } from "./playerAuth";
(window as any).Pusher = Pusher;
const echo = new Echo({
  broadcaster: "pusher",
  id: import.meta.env.VITE_APP_ID,
  key: import.meta.env.VITE_APP_KEY,
  wsHost: import.meta.env.VITE_APP_HOST,
  wsPort: import.meta.env.VITE_APP_PORT,
  cluster: import.meta.env.VITE_APP_CLUSTER,
  // Only the tests talk to a local server without TLS.
  forceTLS: import.meta.env.VITE_APP_SCHEME !== "http",
  encrypted: true,
  disableStats: true,
  enabledTransports: ["ws", "wss"],
  // Private channels are signed by the API: hosts prove themselves with their
  // login token, players with the token they got when joining.
  authorizer: (channel: { name: string }) => ({
    authorize: (
      socketId: string,
      callback: (error: Error | null, data: any) => void
    ) => {
      const hostToken = localStorage.getItem(constants.localStorage.TOKEN);
      fetch(`${constants.baseApiUrl}/broadcasting/auth`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(hostToken ? { Authorization: `Bearer ${hostToken}` } : {}),
          ...playerHeaders(),
        },
        body: JSON.stringify({ socket_id: socketId, channel_name: channel.name }),
      })
        .then((response) =>
          response.ok
            ? response.json()
            : Promise.reject(new Error(`Channel auth failed: ${response.status}`))
        )
        .then((data) => callback(null, data))
        .catch((error) => callback(error, null));
    },
  }),
});
export default echo;
