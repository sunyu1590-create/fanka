"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import "@/app/captcha.css";
import CaptchaSlider from "@/components/CaptchaSlider";

declare global {
  interface Window {
    HeikaCaptchaBridge?: {
      onVerified?: (ticket: string) => void;
      onCancel?: () => void;
    };
  }
}

const VALID_PURPOSES = new Set(["login", "signup", "reset"]);

function CaptchaEmbedInner() {
  const params = useSearchParams();
  const rawPurpose = (params.get("purpose") || "login").trim();
  const purpose = VALID_PURPOSES.has(rawPurpose) ? rawPurpose : "login";
  const theme = params.get("theme") === "dark" ? "dark" : "light";

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";
  }, [theme]);

  const handleVerified = (ticket: string) => {
    try {
      window.HeikaCaptchaBridge?.onVerified?.(ticket);
    } catch {
      // ignore bridge error
    }
    try {
      window.parent?.postMessage({ type: "heika-captcha-verified", ticket, purpose }, window.location.origin);
    } catch {
      // ignore postMessage error
    }
  };

  const handleCancel = () => {
    try {
      window.HeikaCaptchaBridge?.onCancel?.();
    } catch {
      // ignore bridge error
    }
    try {
      window.parent?.postMessage({ type: "heika-captcha-cancel", purpose }, window.location.origin);
    } catch {
      // ignore postMessage error
    }
  };

  return (
    <main className="captcha-embed-root">
      <CaptchaSlider
        purpose={purpose}
        embedded
        onVerified={handleVerified}
        onCancel={handleCancel}
      />
    </main>
  );
}

export default function CaptchaEmbedPage() {
  return (
    <Suspense fallback={<main className="captcha-embed-root" />}>
      <CaptchaEmbedInner />
    </Suspense>
  );
}
