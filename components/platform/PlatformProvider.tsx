"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PlatformController } from "@/lib/platform/controller";
import type { PlatformControllerSnapshot, PlatformId } from "@/lib/platform/types";

const PlatformContext = createContext<{
  controller: PlatformController;
  state: PlatformControllerSnapshot;
} | null>(null);

export function PlatformProvider({
  initialPlatformId = "heika-read",
  children,
}: {
  initialPlatformId?: PlatformId;
  children: ReactNode;
}) {
  const controller = useMemo(
    () =>
      new PlatformController({
        initialPlatformId,
        featureChecker: async (flagKey) => {
          try {
            const res = await fetch("/api/v1/platform/registry", { cache: "no-store" });
            if (!res.ok) return false;
            const json = (await res.json()) as { data?: { flags?: Record<string, boolean> } };
            return Boolean(json.data?.flags?.[flagKey]);
          } catch {
            return false;
          }
        },
      }),
    [initialPlatformId],
  );

  const [state, setState] = useState<PlatformControllerSnapshot>(() => controller.getState());

  useEffect(() => controller.subscribe(setState), [controller]);

  return (
    <PlatformContext.Provider value={{ controller, state }}>
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform must be used within PlatformProvider");
  return ctx;
}
