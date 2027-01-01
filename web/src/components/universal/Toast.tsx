import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

type Toast = { success: boolean; text: string; id: string };
type ToastContextType = (success: boolean, text: string) => void;

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("toast must be used within a toastProvider");
  }
  return context;
};

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast: ToastContextType = (success, text) => {
    const id = uuidv4();
    // The same message again replaces the old one instead of piling up.
    setToasts((old) => [...old.filter((toast) => toast.text !== text), { success, text, id }].slice(-3));
    setTimeout(() => removeToast(id), success ? 2200 : 4500);
  };

  // Anything nobody caught: say so instead of failing silently.
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      console.error(event.reason);
      showToast(false, "Radās neparedzēta kļūda. Mēģini vēlreiz vai ielādē lapu no jauna.");
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prevToasts) => prevToasts.filter((toast) => toast.id !== id));
  };

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((toast) => (
          <button key={toast.id} type="button" data-ok={toast.success} onClick={() => removeToast(toast.id)}>
            {toast.success ? <Check /> : <X />} {toast.text}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
