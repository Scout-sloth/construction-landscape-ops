"use client";

import { useState } from "react";

export type EmailAssetOption = {
  id: string;
  name: string;
  subject: string;
  body: string;
};

type Props = {
  assets: EmailAssetOption[];
  defaultSubject: string;
  defaultBody: string;
};

/**
 * Campaign send form fields: pick an email asset template to prefill
 * subject/body. Recipients stay outside this component (client records).
 */
export function CampaignEmailFields({
  assets,
  defaultSubject,
  defaultBody,
}: Props) {
  const [selectedId, setSelectedId] = useState("");
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState(defaultBody);

  function onTemplateChange(assetId: string) {
    setSelectedId(assetId);
    if (!assetId) {
      setSubject(defaultSubject);
      setBody(defaultBody);
      return;
    }
    const asset = assets.find((item) => item.id === assetId);
    if (!asset) return;
    setSubject(asset.subject.trim() || defaultSubject);
    setBody(asset.body.trim() || defaultBody);
  }

  return (
    <>
      <div className="field">
        <label htmlFor="email_asset_id">Email template</label>
        {assets.length === 0 ? (
          <p className="muted" style={{ margin: "0.35rem 0 0" }}>
            No email assets yet. Create one under Assets, then pick it here to
            prefill subject and body.
          </p>
        ) : (
          <select
            id="email_asset_id"
            name="email_asset_id"
            value={selectedId}
            onChange={(event) => onTemplateChange(event.target.value)}
            autoComplete="off"
          >
            <option value="">
              Campaign default
              {defaultSubject.trim() ? ` · ${defaultSubject.trim()}` : ""}
            </option>
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name}
                {asset.subject.trim() ? ` · ${asset.subject.trim()}` : ""}
              </option>
            ))}
          </select>
        )}
        <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.82rem" }}>
          Choosing a template fills subject and message below. You can still
          edit before sending. Recipients stay the selected clients.
        </p>
      </div>
      <div className="form-grid">
        <div className="field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="campaign_email_subject">Subject</label>
          <input
            id="campaign_email_subject"
            name="subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            required
            autoComplete="off"
          />
        </div>
        <div className="field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="campaign_email_body">Message</label>
          <textarea
            id="campaign_email_body"
            name="body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Message for selected clients"
            required
            rows={4}
            autoComplete="off"
          />
        </div>
      </div>
    </>
  );
}
