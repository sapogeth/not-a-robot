import Link from "next/link";
import { FormHeader } from "@/components/form-header";

// The 404 is a form too.
export default function NotFound() {
  return (
    <main className="desk">
      <div className="sheet">
        <FormHeader sub="Notice" />
        <section className="verdict">
          <div className="cell determination">
            <span className="lbl">Determination</span>
            <div className="stamp fail">Not on file</div>
            <div className="class-label">No record matches this reference number</div>
          </div>
          <div className="cell remarks">
            <span className="lbl">Examiner&apos;s remarks</span>
            <p className="pen">This case file doesn&apos;t exist, or it was filed under an older form. Nothing personal.</p>
          </div>
          <div className="actions">
            <Link className="btn primary" href="/">
              Prove you&apos;re human instead →
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
