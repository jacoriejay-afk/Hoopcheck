import {NextResponse} from "next/server";

export const dynamic = "force-dynamic";

// Installed clients may still call this URL. Never issue new reservations
// or upload tokens. Historical review, download and erasure are separate.
export function POST() {
  return NextResponse.json({error:"Verification Video has been retired."},{
    status:410,headers:{"Cache-Control":"private, no-store"},
  });
}
