import React from "react";
import {InvoicesScreen} from "./InvoicesScreen";
export function InvoiceAuditAndExportView({supabase,tenantId,userId,currencyCode}:{supabase:any;tenantId:string;userId:string;currencyCode:string}){
 return <InvoicesScreen supabase={supabase} tenantId={tenantId} userId={userId} currencyCode={currencyCode}/>;
}