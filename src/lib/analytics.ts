// Browser-side event helper. Fire-and-forget; never blocks the UI.

function anonId(): string {
  try {
    const existing = localStorage.getItem("nar_anon");
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem("nar_anon", id);
    return id;
  } catch {
    return "anon";
  }
}

export type Attribution = { ref?: string; utmSource?: string; utmMedium?: string; utmCampaign?: string };

export function readAttribution(): Attribution {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const stored = (() => {
    try {
      return JSON.parse(sessionStorage.getItem("nar_attr") || "{}") as Attribution;
    } catch {
      return {};
    }
  })();
  // Short share param: ?s=x | li | n | c  (X, LinkedIn, native share, copied link)
  const short = q.get("s");
  const shortSource = short ? ({ x: "x", li: "linkedin", n: "native", c: "copy" } as Record<string, string>)[short] : undefined;
  const attr: Attribution = {
    ref: q.get("ref") || stored.ref || undefined,
    utmSource: q.get("utm_source") || shortSource || stored.utmSource || (document.referrer ? safeHost(document.referrer) : undefined),
    utmMedium: q.get("utm_medium") || (shortSource ? "share" : undefined) || stored.utmMedium || undefined,
    utmCampaign: q.get("utm_campaign") || stored.utmCampaign || undefined,
  };
  try {
    sessionStorage.setItem("nar_attr", JSON.stringify(attr));
  } catch {
    /* private mode */
  }
  return attr;
}

function safeHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

export function track(event: string, props: Record<string, string | number | boolean | null | undefined> = {}) {
  if (typeof window === "undefined") return;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(props)) if (v !== undefined) clean[k] = v;
  const body = JSON.stringify({ event, anonId: anonId(), props: clean });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }));
      return;
    }
  } catch {
    /* fall back to fetch */
  }
  void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(
    () => undefined,
  );
}
