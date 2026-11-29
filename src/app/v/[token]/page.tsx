import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormHeader } from "@/components/form-header";
import { Officer } from "@/components/officer";
import { ShareView } from "@/components/share-view";
import { loadShare, type SharedResult } from "@/lib/server/share";

type Props = { params: Promise<{ token: string }> };

async function load(token: string): Promise<SharedResult | null> {
  return loadShare(token);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const s = await load(token);
  if (!s) return { title: "Case file not found", robots: { index: false } };
  const title = s.passed ? `Verified human: ${s.score}%. Can you pass?` : `Bot suspected: only ${s.score}% human. Can you pass?`;
  const image = `/api/card?t=${encodeURIComponent(decodeURIComponent(token))}`;
  return {
    title,
    description: s.generic ? "Take the 90-second voice CAPTCHA and see if you pass." : `Officer's note: "${s.line}" Take the 90-second voice CAPTCHA.`,
    openGraph: { title, description: s.generic ? "A 90-second voice interview with a suspicious officer. Can you pass?" : `Officer's note: "${s.line}"`, images: [image] },
    twitter: { card: "summary_large_image", title, images: [image] },
  };
}

export default async function SharePage({ params }: Props) {
  const { token } = await params;
  const s = await load(token);
  if (!s) notFound();
  return (
    <main className="desk">
      <div className="sheet">
        <FormHeader sub="Case file" />
        <ShareView score={s.score} passed={s.passed} />
        <section className="verdict">
          <div className="row r2 v-top">
            <div className="cell determination">
              <span className="lbl">5. Determination</span>
              <div className={`stamp ${s.passed ? "pass" : "fail"}`}>{s.passed ? "Verified human" : "Bot suspected"}</div>
              <div className="class-label">Classification: {s.label}</div>
            </div>
            <div className="cell index-cell">
              <span className="lbl">6. Humanity index</span>
              <div className="index-n big">
                {s.score}
                <small>%</small>
              </div>
            </div>
          </div>
          <div className="cell remarks">
            <span className="lbl">7. {s.generic ? "Standard remarks" : "Examiner's remarks"}</span>
            <div className="note">
              <div className="photo sm">
                <Officer size={64} square suspicious={!s.passed} />
              </div>
              <p className="pen">{s.line}</p>
            </div>
            {s.quote && (
              <p className="quote">
                Most human moment on file: <q>{s.quote}</q>
              </p>
            )}
          </div>
          <div className="actions">
            <Link className="btn primary cta" href="/?utm_source=share_page&utm_medium=referral">
              Think you&apos;re more human? Take the test →
            </Link>
          </div>
        </section>
        <div className="share-page">
          <p className="copyline">COPY 2 — RECIPIENT</p>
        </div>
      </div>
    </main>
  );
}
