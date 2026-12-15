import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Basketball Game Schedule",
  description: "Find upcoming basketball fixtures, local tip-off times and schedule changes for covered leagues on HoopCheck.",
  alternates: { canonical: "/live-games" },
};

export default function LiveGamesLayout({ children }: Readonly<{ children: React.ReactNode }>) { return children; }
