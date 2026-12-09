import { createContext, useCallback, useContext, useState } from "react";

/** A button on the notice, such as Undo. */
export interface PopupAction {
  label: string;
  onClick: () => void;
}

interface PopupParams {
  header: string;
  message: string;
  icon: string;
  action?: PopupAction;
}

interface PopupContextType {
  isOpen: boolean;
  showPopup: (params: PopupParams) => void;
  hidePopup: () => void;
  popupHeader: string;
  popupMessage: string;
  popupIcon: string;
  popupAction: PopupAction | null;
  /** Bumps on every notice, so a new one restarts the timer. */
  popupKey: number;
}

interface Props {
  children: React.ReactNode;
}

const PopupContext = createContext<PopupContextType | undefined>(undefined);

export const PopupProvider: React.FC<Props> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [popupHeader, setPopupHeader] = useState("");
  const [popupMessage, setPopupMessage] = useState("");
  const [popupIcon, setPopupIcon] = useState("");
  const [popupAction, setPopupAction] = useState<PopupAction | null>(null);
  const [popupKey, setPopupKey] = useState(0);

  const showPopup = useCallback(
    ({ header, message, icon, action }: PopupParams) => {
      setIsOpen(true);
      setPopupHeader(header);
      setPopupMessage(message);
      setPopupIcon(icon);
      setPopupAction(action ?? null);
      setPopupKey((key) => key + 1);
    },
    [],
  );

  const hidePopup = useCallback(() => {
    setIsOpen(false);
  }, []);

  return (
    <PopupContext.Provider
      value={{
        isOpen,
        showPopup,
        hidePopup,
        popupHeader,
        popupMessage,
        popupIcon,
        popupAction,
        popupKey,
      }}
    >
      {children}
    </PopupContext.Provider>
  );
};

export const usePopup = () => {
  const context = useContext(PopupContext);
  if (context === undefined) {
    throw new Error("usePopup must be used within a PopupProvider");
  }
  return context;
};
