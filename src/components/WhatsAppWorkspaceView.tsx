import React from "react";import {MessagingWorkspace} from "./MessagingWorkspace";
export function WhatsAppWorkspaceView(props:{supabase:any;tenantId:string}){return <MessagingWorkspace {...props} platform="whatsapp"/>;}
