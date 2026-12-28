import { useEffect, useState } from "react";
import { constants } from "../../../constants";
import { getCurrentUser } from "../../universal/functions";
import { useNavigate } from "react-router-dom";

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
    <div className="flex flex-col min-h-screen overflow-x-hidden bg-gradient-to-r from-[#31587A] to-[#3C3266] place-items-center justify-center gap-12">
      <h1 className="text-white font-bold text-4xl">Autorizācija</h1>
      {error && (
        <p role="alert" className="text-white text-lg">
          {error}
        </p>
      )}
      <button
        onClick={startLogin}
        className="flex h-12 w-80 items-center justify-center rounded-md bg-[#E63946] text-xl font-bold text-white shadow-lg transition-all hover:bg-opacity-50"
      >
        Ienākt ar edijs.org kontu
      </button>
    </div>
  );
};

export default AdminLogin;
