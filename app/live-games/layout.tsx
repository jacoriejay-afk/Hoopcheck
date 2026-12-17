import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { gameSchedulePublished } from "../../lib/game-schedule/release";

export const metadata: Metadata = {
  title: "Basketball Game Schedule",
  description: "Find upcoming basketball fixtures, local tip-off times and schedule changes for covered leagues on HoopCheck.",
  robots: gameSchedulePublished ? undefined : { index: false, follow: false },
  alternates: { canonical: "/live-games" },
};

export default function LiveGamesLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if(!gameSchedulePublished)redirect("/directory");
  return children;
}
