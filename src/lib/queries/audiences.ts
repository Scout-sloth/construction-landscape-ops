import { envSql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Audience, AudienceMember } from "../types";
import { parseAudienceMeta } from "../types";

export async function listAudiences() {
  await ensureSeedData();
  return envSql<Audience & { member_count: number }>((t) => ({
    text: `select a.*,
            (select count(*)::int from ${t.audience_members} m where m.audience_id = a.id) as member_count
           from ${t.audiences} a
           order by a.updated_at desc, a.created_at desc`,
  }));
}

export async function getAudience(id: string) {
  await ensureSeedData();
  const rows = await envSql<Audience>((t) => ({
    text: `select * from ${t.audiences} where id = $1`,
    params: [id],
  }));
  const audience = rows[0];
  if (!audience) return null;
  return {
    ...audience,
    source_meta: parseAudienceMeta(audience.source_meta),
  };
}

export async function listAudienceMembers(audienceId: string) {
  await ensureSeedData();
  return envSql<AudienceMember>((t) => ({
    text: `select m.*, c.name as contact_name
           from ${t.audience_members} m
           left join ${t.contacts} c on c.id = m.contact_id
           where m.audience_id = $1
           order by m.display_name asc, m.email asc`,
    params: [audienceId],
  }));
}
