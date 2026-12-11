import "server-only";
import {canPurchasePlayProduct,playProduct} from "../../billing/play-products";
import type {createPlayProductionVerificationClient} from "./production-verification";
type Session={owner:string;sessionId:string;role:string};
/** Production counterpart of createPlayCatalogAdapter (catalog-adapter.ts).
 * Approved production storefront selection is server-owned. An arbitrary
 * client currency or profile country cannot select a cheaper regional
 * price. Rows come from the production Developer API client only. */
export function createPlayProductionCatalogAdapter(p:{enabled:()=>boolean;provider:ReturnType<typeof createPlayProductionVerificationClient>;approvedRegion:(s:Session,hint?:{storefrontCountry?:unknown})=>Promise<string|null>;canStartPlayBilling:(s:Session)=>Promise<boolean>}){
 return async(s:Session,hint?:{storefrontCountry?:unknown})=>{
  if(!p.enabled()||!await p.canStartPlayBilling(s))return [];
  const region=await p.approvedRegion(s,hint);if(!region||!/^[A-Z]{2}$/.test(region)||!p.enabled())return [];
  const rows=await p.provider.readRegionalCatalog(region);
  if(!p.enabled()||!await p.canStartPlayBilling(s)||await p.approvedRegion(s,hint)!==region)return [];
  // Rows are tagged with the region whose catalog produced them, so the
  // intent issued from a quote binds that region (H1 fulfillment gate).
  return rows.filter(row=>{const product=playProduct(row.productId,row.basePlanId);return product!==null&&canPurchasePlayProduct(s.role,product);}).map(row=>({...row,region}));
 };
}
