import { useEffect, useState } from "react";
import { constants } from "../../../constants";
import { getCurrentUser } from "../../universal/functions";
import { useNavigate } from "react-router-dom";
import { Backdrop, Owl } from "../../../game/Art";

const errors: Record<string, string> = {
  account: "Šim kontam nav piekļuves Erudītam.",
  failed: "Neizdevās ienākt. Mēģini vēlreiz.",
};

// The API sends the browser back here with #token=... or #error=...
const NONCE_KEY = "sso-nonce";

const startLogin = () => {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
  sessionStorage.setItem(NONCE_KEY, nonce);
  window.location.assign(`${constants.baseApiUrl}/auth/sso?nonce=${nonce}`);
};

const readResult = () => new URLSearchParams(window.location.hash.slice(1));

const AdminLogin = () => {
  const [error] = useState(() => {
    const code = readResult().get("error");
    return code ? errors[code] ?? errors.failed : null;
  });

  const navigate = useNavigate();

  useEffect(() => {
    const token = readResult().get("token");
    const nonce = sessionStorage.getItem(NONCE_KEY);
    // Only a login started in this tab counts, so a link cannot log someone in.
    if (token && nonce && readResult().get("nonce") === nonce) {
      sessionStorage.removeItem(NONCE_KEY);
      localStorage.setItem(constants.localStorage.TOKEN, token);
    }
    if (window.location.hash) {
      // Keep the token out of the address bar and history.
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }

    getCurrentUser().then((user) => {
      if (user) {
        navigate("/admin/games", { replace: true });
      }
    });
  }, []);

  return (
    <div className="landing landing-login">
      <Backdrop />
      <main>
        <div className="landing-join">
          <Owl mood={error ? "sad" : "idle"} />
          <h1>Spēļu vadītājiem</h1>
          <p>Veido spēles un vadi tās uz lielā ekrāna.</p>
          {error && <p role="alert">{error}</p>}
          <button onClick={startLogin} className="btn btn-primary btn-big">
            Ienākt ar edijs.org kontu
          </button>
        </div>
      </main>
    </div>
  );
};

export default AdminLogin;
