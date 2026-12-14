-- Remove campaign feature completely (live + sandbox + shared templates).
-- Keep public.assets as a standalone library.
-- Drop dependent tables first, then contacts.campaign_id, then campaigns.

-- ---- env-scoped dependents ----

drop table if exists live.campaign_outreaches;
drop table if exists sandbox.campaign_outreaches;

drop table if exists live.campaign_assets;
drop table if exists sandbox.campaign_assets;

drop table if exists live.campaign_stages;
drop table if exists sandbox.campaign_stages;

drop table if exists live.campaign_responses;
drop table if exists sandbox.campaign_responses;

-- ---- contacts.campaign_id (FK to campaigns) ----

drop index if exists live_contacts_campaign_idx;
drop index if exists sandbox_contacts_campaign_idx;

alter table live.contacts drop column if exists campaign_id;
alter table sandbox.contacts drop column if exists campaign_id;

-- ---- campaigns ----

drop table if exists live.campaigns;
drop table if exists sandbox.campaigns;
drop table if exists public.campaigns;

-- ---- shared campaign templates (assets stay) ----

drop table if exists public.campaign_templates;
