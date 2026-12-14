import { NextResponse } from "next/server";
import { authorizeModeratorRequest } from "../../../../../lib/server/review-moderation";

const reportStatuses = ["resolved", "dismissed"] as const;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ reportId: string }> }
) {
  const auth = await authorizeModeratorRequest(request);
  if (!auth.ok) return auth.response;

  const { reportId } = await params;
  if (!uuidPattern.test(reportId)) {
    return NextResponse.json(
      { error: "Invalid report ID." },
      { status: 400 }
    );
  }

  let body: { status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  if (
    typeof body?.status !== "string" ||
    !reportStatuses.includes(
      body.status as (typeof reportStatuses)[number]
    )
  ) {
    return NextResponse.json(
      { error: "Invalid report status." },
      { status: 400 }
    );
  }

  // One service-only RPC commits the first decision and its audit together.
  // Never fall back to a client update or a separate audit write.
  const { data, error } = await auth.supabase.rpc("decide_review_report_with_audit", {
    p_report_id: reportId,
    p_actor_id: auth.user.id,
    p_status: body.status,
  });

  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return NextResponse.json({ error: "Report moderation is temporarily unavailable." }, { status: 503 });
    }
    console.error("Atomic report moderation failed:", error.code);
    return NextResponse.json({ error: "Unable to confirm the report decision. Refresh the report list before retrying." }, { status: 500 });
  }
  if (data === "missing") return NextResponse.json({ error: "Report not found." }, { status: 404 });
  if (data === "conflict") return NextResponse.json(
    { error: "This report was already reviewed. Refresh the report list.", code: "report_conflict" },
    { status: 409 }
  );
  if (data !== "decided") return NextResponse.json(
    { error: "Unable to confirm the report decision. Refresh the report list before retrying." }, { status: 500 }
  );
  return NextResponse.json({ success: true });
}
