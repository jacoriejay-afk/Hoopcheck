"use client";

import { useEffect, useState } from "react";

type WorkspaceAccess = {owner:boolean;staff:boolean;ambassador:boolean};

// Navigation visibility only. The server independently verifies identity,
// MFA and workspace grants. This lookup never receives layout experiment data.
export function useAccountWorkspaceAccess(userId:string|null, signedIn:boolean) {
  const [workspace,setWorkspace]=useState<{id:string;access:WorkspaceAccess}|null>(null);
  useEffect(()=>{
    setWorkspace(null);
    if(!signedIn||!userId)return;
    const controller=new AbortController();
    void fetch("/api/account/workspaces",{cache:"no-store",signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then(result=>{
        if(!controller.signal.aborted&&result?.userId===userId)setWorkspace({id:userId,access:{
          owner:result.owner===true,staff:result.staff===true,ambassador:result.ambassador===true,
        }});
      }).catch(()=>{});
    return ()=>controller.abort();
  },[signedIn,userId]);
  return signedIn&&workspace?.id===userId?workspace.access:null;
}
