import { androidAssetLinks } from "../../../lib/android-asset-links.mjs";

export const dynamic = "force-dynamic";

export function GET() {
  const data = androidAssetLinks(
    process.env.HOOPCHECK_ANDROID_APP_LINKS_ENABLED,
    process.env.HOOPCHECK_ANDROID_PLAY_SIGNING_SHA256,
  );
  if (!data) {
    return Response.json({ error: "Android App Links are not enabled." }, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return Response.json(data, {
    headers: { "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" },
  });
}
