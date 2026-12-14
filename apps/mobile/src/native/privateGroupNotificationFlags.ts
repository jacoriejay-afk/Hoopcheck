// No in-app target resolution or preference controls until the reviewed backend is activated separately.
export const privateNativeGroupNotificationsEnabled =
 process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENABLED === "true" &&
 process.env.EXPO_PUBLIC_HOOPCHAT_PRIVATE_GROUP_NOTIFICATIONS_ENABLED === "true";
