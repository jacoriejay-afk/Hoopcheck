export const professionalVerificationEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_PROFESSIONAL_VERIFICATION_ENABLED === "true";
export const verificationDocumentsBucket = "player-verification-documents";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type VerificationDecision = "pending" | "approved" | "rejected";
export type VerificationTeam = {id:string; name:string; country:string|null; league_name:string|null; directory:"mens"|"womens"};
export type ProfessionalEvidence = {mime:string; extension:string; bytes:ArrayBuffer};

export function readProfessionalDecision(row: unknown, owner: string, receiptId?: string): VerificationDecision {
  if (!row || typeof row!=="object") throw Error("Verification request not found.");
  const value = row as Record<string, unknown>;
  if (value.user_id!==owner || typeof value.id!=="string" || !uuid.test(value.id) || (receiptId && value.id!==receiptId) ||
    (value.status!=="pending" && value.status!=="approved" && value.status!=="rejected"))
    throw Error("Verification request could not be confirmed.");
  return value.status;
}
export function verificationProofLink(input: string) {
  const link = input.trim();
  if (!link) return null;
  let parsed: URL;
  try { parsed = new URL(link); } catch { throw Error("Enter a valid public HTTPS link."); }
  if (link.length>500 || parsed.protocol!=="https:" || parsed.username || parsed.password || !parsed.hostname.includes("."))
    throw Error("Enter a valid public HTTPS link.");
  return link;
}
type Submission = {owner:string; id:string; team:VerificationTeam|null; link:string; note:string; evidence:ProfessionalEvidence|null; kind:"basketball_license"|"other"};
export function professionalSubmission({owner,id,team,link,note,evidence,kind}: Submission) {
  if(!uuid.test(owner)||!uuid.test(id))throw Error("Sign in to submit your request.");
  if(team&&(!uuid.test(team.id)||!["mens","womens"].includes(team.directory)))throw Error("Select a team from the directory.");
  const evidence_url = verificationProofLink(link);
  if(!team&&!evidence_url&&!evidence)throw Error("Select a team, provide a public basketball link, or attach a document.");
  const extension=({"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"} as Record<string,string>)[evidence?.mime??""];
  if(evidence&&(!extension||extension!==evidence.extension||evidence.bytes.byteLength<12||evidence.bytes.byteLength>10*1024*1024||
    (kind!=="basketball_license"&&kind!=="other")))throw Error("Choose a valid basketball document up to 10 MB.");
  return {id,user_id:owner,status:"pending" as const,
    team_id:team?.directory==="mens"?team.id:null,womens_team_id:team?.directory==="womens"?team.id:null,
    current_team:team?.name.slice(0,120)||null,current_country:team?.country?.slice(0,80)||null,league:team?.league_name?.slice(0,120)||null,
    evidence_url,note:note.trim().slice(0,1000)||null,document_type:evidence?kind:null,
    document_path:evidence?owner+"/"+id+"."+extension:null,document_uploaded_at:evidence?new Date().toISOString():null};
}
