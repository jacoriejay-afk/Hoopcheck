// Stable decorative colors identify repeated authors within a discussion.
// They do not represent an account role or verification status.
const memberColors = ["#934629", "#32617b", "#66518b", "#356956", "#884765", "#755621"] as const;

export function discussionMemberColor(authorId: string): string {
  let hash = 0;
  for (let i = 0; i < authorId.length; i++) {
    hash = (hash * 31 + authorId.charCodeAt(i)) >>> 0;
  }
  return memberColors[hash % memberColors.length];
}
