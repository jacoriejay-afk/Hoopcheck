# HoopGroups author withdrawal

Web (`NEXT_PUBLIC_HOOPGROUPS_WITHDRAW_ENABLED`) and native (`EXPO_PUBLIC_HOOPGROUPS_WITHDRAW_ENABLED`) default off. Activate only after the reviewed SQL is applied in the approved environment with the private-access channel foundation, and signed-in tests pass.

Verify that authors can withdraw existing pending and approved posts in an accessible channel. Confirm exact receipt and that the original disappears after refresh. A reply stays in the discussion and its original is unavailable. Rejected, already removed, another author's post (even for staff), wrong space/channel, stale session, revoked membership and invisible private channels must not be withdrawn via this RPC. Staff removal routes and audit events are unchanged. This is withdrawal from discussion, not data erasure.
