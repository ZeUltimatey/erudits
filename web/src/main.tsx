import React from "react";
import ReactDOM from "react-dom/client";
import { Play } from "./components/player/pages/Play.tsx";
import { ControlRoom } from "./components/admin/panel/ControlRoom.tsx";
import { Screen } from "./components/admin/panel/Screen.tsx";
import { LandingPage } from "./components/player/pages/LandingPage.tsx";
import "./index.css";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import AdminLogin from "./components/admin/pages/Login.tsx";
import { GameEditor } from "./components/admin/pages/GameEditor.tsx";
import { AdminGames } from "./components/admin/pages/Games.tsx";
import { Crash, NotFound } from "./components/universal/Crash.tsx";
import { ToastProvider } from "./components/universal/Toast.tsx";
import { ConfirmationProvider } from "./components/universal/ConfirmationWindowContext.tsx";

const router = createBrowserRouter([
  {
    errorElement: <Crash />,
    children: [
      {
        path: "/",
        element: <LandingPage />,
      },
      {
        path: "admin/login",
        element: <AdminLogin />,
      },
      {
        path: "admin/games",
        element: <AdminGames />,
      },
      { path: "admin/games/:gameId", element: <GameEditor /> },
      { path: "admin/games/:gameId/:kind/:itemId", element: <GameEditor /> },
      { path: "play", element: <Play /> },
      // Addresses used before the redesign.
      { path: "play/*", element: <Navigate to="/play" replace /> },
      { path: "admin/panel/:instanceId", element: <ControlRoom /> },
      { path: "admin/screen/:instanceId", element: <Screen /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ToastProvider>
      <ConfirmationProvider>
        <RouterProvider router={router} />
      </ConfirmationProvider>
    </ToastProvider>
  </React.StrictMode>
);
