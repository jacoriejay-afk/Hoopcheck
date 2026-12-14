export type FeedTrustSignals={blockCredentialRequest:boolean;recruitmentPayment:boolean;authorityClaim:boolean;offPlatformRecruitment:boolean};
const normalize=(text:string)=>text.normalize("NFKC").toLowerCase().replace(/[\u200b-\u200d\ufeff]/g,"").replace(/\s+/gu," ").trim();
const recruitment=/\b(?:tryouts?|recruitment|recruiting|roster spots?|player contracts?|basketball contracts?|signing bonuses?|agent representation|overseas contracts?|scholarships?)\b/i;
const payment=/\b(?:upfront|advance|registration|processing|application|placement|visa|release|tryout)\s+(?:fees?|payments?|deposits?)\b|\b(?:pay|wire|transfer|send)\s+(?:us\s+|me\s+)?(?:\$|€|£|usd\b|eur\b|money\b|a deposit\b)/i;
const authority=/\b(?:i am|i'm|we are|we're)\s+(?:an?\s+|the\s+)?(?:official|authorized|verified)\s+(?:hoopcheck\s+)?(?:agent|recruiter|representative|administrator|admin|support|staff|scout)\b|\b(?:official hoopcheck support|hoopcheck administrator)\b/i;
const offPlatform=/\b(?:whatsapp|telegram|signal app|cash\s?app|western union|gift cards?|crypto(?:currency)?|bitcoin)\b/i;
const credentialRequest=/^(?:please\s+)?(?:send|share|give|provide|message|dm|text)\s+(?:(?:me|us)\s+)?your\s+(?:account\s+)?(?:password|seed phrase|recovery phrase|one[- ]time (?:password|code)|verification code|security code|2fa code|otp)\b/i;
export function screenFeedTrust(input:string):FeedTrustSignals{
 const text=normalize(input),recruiting=recruitment.test(text);
 // A narrow direct-request rule avoids classifying discussions of fraud,
 // quotations and security education as solicitations.
 return {blockCredentialRequest:credentialRequest.test(text),recruitmentPayment:recruiting&&payment.test(text),authorityClaim:authority.test(text),offPlatformRecruitment:recruiting&&offPlatform.test(text)};
}
export function feedTrustWarnings(signals:FeedTrustSignals):string[]{
 const warnings:string[]=[];
 if(signals.blockCredentialRequest)warnings.push("Never share passwords, recovery phrases or one-time security codes.");
 if(signals.recruitmentPayment)warnings.push("This recruitment post references payment. Independently verify the organization and contract before sending money.");
 if(signals.authorityClaim)warnings.push("An authority claim in a caption is not verification. Confirm identity and authorization through official sources.");
 if(signals.offPlatformRecruitment)warnings.push("Verify recruitment contacts before moving conversations or payments outside HoopCheck.");
 return warnings;
}
