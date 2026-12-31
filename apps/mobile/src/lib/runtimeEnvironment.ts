import { createNativeRuntimeLatch } from "./runtimeEnvironmentCore";
const runtime = createNativeRuntimeLatch({}, {"database":"https://oibsppyngtbfaitlxlvl.supabase.co","api":"https://hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app","approvedApi":"https://hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app","publishableKey":"sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz","approvedPublishableKey":"sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz"});
runtime.selectReviewBeforeImport();
export const nativeEnvironment = runtime.read;
