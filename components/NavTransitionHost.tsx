"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import {
  cancelActiveShell,
  subscribeNavTransition,
  type NavShellState,
} from "@/lib/nav-transition";

/**
 * Global fixed overlay host for Tier-1 Shell-First push/zoom transitions.
 * Renders `null` when idle so it adds zero DOM or paint overhead between navigations.
 */
export default function NavTransitionHost() {
  const router = useRouter();
  const [shell, setShell] = useState<NavShellState | null>(null);

  useEffect(() => subscribeNavTransition(setShell), []);

  if (!shell) return null;

  const handleBack = () => {
    cancelActiveShell();
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    }
  };

  return (
    <SceneLoadingShell
      key={shell.id}
      scene={shell.scene}
      overlay
      showHeader
      markLoading={false}
      phase={shell.phase}
      dir={shell.dir}
      onBack={handleBack}
    />
  );
}
