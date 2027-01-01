import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

// Create a context for the confirmation dialog
interface ConfirmationContextType {
  confirm: (message: string) => Promise<boolean>;
  setIsOpen: (isOpen: boolean) => void;
}

const ConfirmationContext = createContext<ConfirmationContextType | undefined>(
  undefined
);

export const ConfirmationProvider = ({ children }: { children: ReactNode }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [resolvePromise, setResolvePromise] =
    useState<(value: boolean) => void | null>();

  // Function to open the confirmation dialog
  const confirm = useCallback((message: string) => {
    setMessage(message);
    setIsOpen(true);

    return new Promise<boolean>((resolve) => {
      setResolvePromise(() => resolve);
    });
  }, []);

  // Functions to handle user response
  const handleConfirm = () => {
    setIsOpen(false);
    if (resolvePromise) resolvePromise(true);
  };

  const handleCancel = () => {
    setIsOpen(false);
    if (resolvePromise) resolvePromise(false);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen) {
        handleCancel();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleCancel]);

  const ConfirmationDialog = () =>
    isOpen && (
      <div className="modal" role="dialog" aria-modal="true" aria-label="Apstiprinājums">
        <div>
          <h2>{message}</h2>
          <div className="modal-actions">
            <button className="btn" onClick={handleCancel}>Atcelt</button>
            <button className="btn btn-primary" autoFocus onClick={handleConfirm}>Jā</button>
          </div>
        </div>
      </div>
    );

  return (
    <ConfirmationContext.Provider value={{ confirm, setIsOpen }}>
      {children}
      <ConfirmationDialog />
    </ConfirmationContext.Provider>
  );
};

// Custom hook to access the confirmation function
export const useConfirmation = () => {
  const context = useContext(ConfirmationContext);
  if (!context) {
    throw new Error(
      "useConfirmation must be used within a ConfirmationProvider"
    );
  }
  return context.confirm;
};
