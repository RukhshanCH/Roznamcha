import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertTitle,
  AlertDescription,
} from "@/components/ui/alert"
import { alertAtom } from "@/store/atoms";
import { useAtom } from "jotai";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

interface AlertItemProps {
  message: string;
  type: 'success' | 'error' | 'info';
}

const AlertItem = ({ message, type }: AlertItemProps) => {
  const [alert,] = useAtom(alertAtom);
  const Icon = type === "success" ? CircleCheck : type === "error" ? CircleAlert : Info;
  const title = type === "success" ? "کامیابی" : type === "error" ? "خرابی" : "معلومات";

  /* Item 62: fade/slide out instead of vanishing when the
     caller's timer flips alertAtom off. The toast stays
     mounted with the .leaving class for the exit animation,
     then unmounts. A new alert during the exit cancels it
     and remounts (new key) so the entrance replays. */
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [showing, setShowing] = useState(0);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const visibleRef = useRef(false);
  visibleRef.current = visible;

  useEffect(() => {
    if (alert) {
      if (exitTimer.current !== undefined) {
        clearTimeout(exitTimer.current);
        exitTimer.current = undefined;
      }
      setLeaving(false);
      setVisible(true);
      setShowing((count) => count + 1);
      return;
    }
    if (!visibleRef.current) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setVisible(false);
      return;
    }
    setLeaving(true);
    exitTimer.current = setTimeout(() => {
      setVisible(false);
      setLeaving(false);
      exitTimer.current = undefined;
    }, 250);
  }, [alert]);

  useEffect(() => () => {
    if (exitTimer.current !== undefined) clearTimeout(exitTimer.current);
  }, []);

  return (
    <div>
      {visible && (
        <Alert
          key={showing}
          className={`custom-alert ${type}${leaving ? " leaving" : ""}`}
          aria-live="polite"
        >
          <span className="alert-icon" aria-hidden="true">
            <Icon size={20} strokeWidth={2.25} />
          </span>
          <div className="alert-content">
            <AlertTitle className="alert-title">{title}</AlertTitle>
            <AlertDescription className="alert-description">{message}</AlertDescription>
          </div>
        </Alert>
      )}
    </div>
  )
}

export default AlertItem
