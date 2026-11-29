"use client";

import { useEffect } from "react";
import { readAttribution, track } from "@/lib/analytics";

export function ShareView({ score, passed }: { score: number; passed: boolean }) {
  useEffect(() => {
    const attr = readAttribution();
    track("share_page_view", { score, passed, ref: attr.ref, source: attr.utmSource });
  }, [score, passed]);
  return null;
}
