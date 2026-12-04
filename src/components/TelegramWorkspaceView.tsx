import React from "react";import {MessagingWorkspace} from "./MessagingWorkspace";
export function TelegramWorkspaceView(props:{supabase:any;tenantId:string}){return <MessagingWorkspace {...props} platform="telegram"/>;}
