import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { gameSchedulePublished } from "../../lib/game-schedule/release";

export const metadata:Metadata=gameSchedulePublished?{}:{robots:{index:false,follow:false}};
export default function FanLiveLayout({children}:Readonly<{children:React.ReactNode}>){
  if(!gameSchedulePublished)redirect("/directory");
  return children;
}
