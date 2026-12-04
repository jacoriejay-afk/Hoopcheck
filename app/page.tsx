import type { Metadata } from "next";
import { cookies } from "next/headers";
import HomeClient from "./HomeClient";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const store = await cookies();
  // Supabase SSR stores sessions in an auth-token cookie, possibly chunked.
  // Do not read or serialize the value; this is not an authenticated session.
  const sessionHint = store.getAll().some(({ name }) => /^sb-[^.]+-auth-token(?:\.\d+)?$/.test(name));
  return <HomeClient sessionHint={sessionHint} />;
}
