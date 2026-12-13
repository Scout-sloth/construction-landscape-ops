import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createAsset } from "@/actions/assets";
import { PageHeader } from "@/components/page-header";
import { ASSET_TYPE_OPTIONS } from "@/lib/types";

export default function NewAssetPage() {
  return (
    <Suspense fallback={<p className="muted">Loading asset form…</p>}>
      <NewAssetContent />
    </Suspense>
  );
}

async function NewAssetContent() {
  await connection();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Assets · New"
        title="New asset"
        description="Add reusable email, SMS, flyer, or custom content. Campaigns add these as scheduleable outreaches."
        actions={
          <Link className="btn btn-secondary" href="/assets">
            Back to assets
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Asset details
        </h2>
        <form action={createAsset} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="name">Name</label>
              <input
                id="name"
                name="name"
                required
                placeholder="Spring patio email"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="asset_type">Type</label>
              <select id="asset_type" name="asset_type" defaultValue="email" autoComplete="off">
                {ASSET_TYPE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="custom_type">Or custom type</label>
              <input
                id="custom_type"
                name="custom_type"
                placeholder="e.g. door_hanger"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="subject">Subject (email)</label>
              <input
                id="subject"
                name="subject"
                placeholder="Used for email assets; optional otherwise"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="body">Body</label>
              <textarea
                id="body"
                name="body"
                rows={6}
                placeholder="Message copy, flyer text, or SMS body"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="notes">Notes</label>
              <textarea
                id="notes"
                name="notes"
                rows={2}
                placeholder="Audience, print size, offer details"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="metadata">Extra metadata (JSON, optional)</label>
              <textarea
                id="metadata"
                name="metadata"
                rows={2}
                placeholder='{"cta":"Book a visit"}'
                autoComplete="off"
              />
            </div>
          </div>
          <div className="row wrap" style={{ gap: "0.65rem" }}>
            <button className="btn" type="submit">
              Create asset
            </button>
            <Link className="btn btn-ghost" href="/assets">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
