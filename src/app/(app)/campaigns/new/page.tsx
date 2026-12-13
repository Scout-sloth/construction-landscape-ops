import { redirect } from "next/navigation";

/** Step-1 create lives on /campaigns; keep this path as a friendly redirect. */
export default function NewCampaignPage() {
  redirect("/campaigns");
}
