"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

export type EmailAssetOption = {
  id: string;
  name: string;
  subject: string;
  body: string;
};

type Props = {
  assets: EmailAssetOption[];
};

/**
 * Campaign send: choose an email asset only. Copy is read-only from the asset.
 */
export function CampaignEmailFields({ assets }: Props) {
  const [selectedId, setSelectedId] = useState(assets[0]?.id ?? "");

  const selected = useMemo(
    () => assets.find((asset) => asset.id === selectedId) ?? null,
    [assets, selectedId],
  );

  if (assets.length === 0) {
    return (
      <p className="muted" style={{ margin: 0 }}>
        No email assets yet.{" "}
        <Link href="/assets/new">Create an email asset</Link>, then send from
        here. Custom messages are not allowed on campaigns.
      </p>
    );
  }

  return (
    <>
      <div className="field">
        <label htmlFor="email_asset_id">Email asset</label>
        <select
          id="email_asset_id"
          name="email_asset_id"
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
          required
          autoComplete="off"
        >
          {assets.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.name}
              {asset.subject.trim() ? ` · ${asset.subject.trim()}` : ""}
            </option>
          ))}
        </select>
        <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.82rem" }}>
          Subject and body come from the asset library. Edit copy under Assets.
        </p>
      </div>
      {selected ? (
        <div
          className="stack"
          style={{
            gap: "0.55rem",
            padding: "0.85rem 1rem",
            border: "1px solid var(--line)",
            borderRadius: "12px",
            background: "rgba(255,255,255,0.45)",
          }}
        >
          <p className="eyebrow" style={{ margin: 0 }}>
            Preview · {selected.name}
          </p>
          <p style={{ margin: 0, fontWeight: 600 }}>
            {selected.subject.trim() || "— no subject —"}
          </p>
          <p className="muted" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
            {selected.body.trim() || "— no body —"}
          </p>
        </div>
      ) : null}
    </>
  );
}
