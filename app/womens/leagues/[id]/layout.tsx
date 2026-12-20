import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { SITE_URL } from "../../../../lib/site-url";

type Props = { children: React.ReactNode; params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const canonical = new URL(`/womens/leagues/${encodeURIComponent(id)}`, SITE_URL).toString();
  const unavailable: Metadata = {
    title: "Women’s Basketball League Unavailable",
    alternates: { canonical },
    robots: { index: false, follow: true },
  };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!uuid.test(id) || !url || !key) return unavailable;
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.from("womens_leagues")
    .select("id,name,country")
    .eq("id", id)
    .eq("active", true)
    .maybeSingle();
  if (error || !data || data.id !== id || !data.name?.trim()) return unavailable;

  const title = `${data.name.trim()} | Women’s Basketball League`;
  const country = data.country?.trim();
  const description = `Explore ${data.name.trim()}, a women’s basketball league${country ? ` in ${country}` : ""}. Find its listed teams on HoopCheck.`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { type: "website", title, description, url: canonical },
  };
}

export default function WomensLeagueSeoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
