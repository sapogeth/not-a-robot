import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Seal } from "@/components/seal";
import { ShareView } from "@/components/share-view";
import { verify, type ShareToken } from "@/lib/server/tokens";

type Props = { params: Promise<{ token: string }> };

function load(token: string): ShareToken | null {
  const s = verify<ShareToken>(decodeURIComponent(token));
  return s && s.k === "share" ? s : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const s = load(token);
  if (!s) return { title: "Case file not found", robots: { index: false } };
  const title = s.passed ? `Verified human: ${s.score}%. Can you pass?` : `Bot suspected: only ${s.score}% human. Can you pass?`;
  const image = `/api/card?t=${encodeURIComponent(decodeURIComponent(token))}`;
  return {
    title,
    description: `Officer's note: "${s.line}" Take the 90-second voice CAPTCHA.`,
    openGraph: { title, description: `Officer's note: "${s.line}"`, images: [image] },
    twitter: { card: "summary_large_image", title, images: [image] },
  };
}

export default async function SharePage({ params }: Props) {
  const { token } = await params;
  const s = load(token);
  if (!s) notFound();
  return (
    <main className="page">
      <header className="topbar">
        <div className="topbar-brand">
          <Seal size={30} />
          <div>
            <div className="dept">Department of Human Verification</div>
            <div className="form-no">Form DHV-7B · Case file</div>
          </div>
        </div>
      </header>
      {s ? (
        <section className="share-page">
          <ShareView score={s.score} passed={s.passed} />
          <div className={`stamp ${s.passed ? "pass" : "fail"}`}>{s.passed ? "Verified human" : "Bot suspected"}</div>
          <div className="score">
            <span className="score-n">{s.score}%</span>
            <span className="score-unit">human</span>
          </div>
          <div className="class-label">Classification: {s.label}</div>
          <blockquote className="note">
            <span>Officer&apos;s note</span>
            {s.line}
          </blockquote>
          {s.quote && (
            <p className="quote">
              Most human moment: <q>{s.quote}</q>
            </p>
          )}
          <Link className="btn primary cta" href="/?utm_source=share_page&utm_medium=referral">
            Think you&apos;re more human? Take the test →
          </Link>
        </section>
      ) : (
        <section className="share-page">
          <h1>This case file is invalid or was tampered with.</h1>
          <Link className="btn primary cta" href="/">Take the test yourself →</Link>
        </section>
      )}
    </main>
  );
}
