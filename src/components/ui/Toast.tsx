"use client";

import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";

export interface ToastMessage {
  id: number;
  type: "ok" | "err";
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDismiss, 4500);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{
              duration: MOTION_DURATION.transition,
              ease: MOTION_EASE_OUT,
            }}
            role="status"
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-sm"
            style={{
              backgroundColor:
                toast.type === "ok" ? "var(--primary-soft)" : "var(--danger-soft)",
              borderColor:
                toast.type === "ok" ? "var(--primary)" : "var(--danger)",
              color: toast.type === "ok" ? "var(--primary)" : "var(--danger)",
            }}
          >
            {toast.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <p className="flex-1 font-medium leading-snug">{toast.text}</p>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup notifikasi"
              className="rounded p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
