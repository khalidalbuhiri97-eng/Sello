export type Tenant={id:string;name:string;slug:string;currency_code:string;max_discount_percent:number;reply_style:string;is_active:boolean};
export type CatalogItem={id:string;tenant_id:string;name:string;description:string|null;item_type:string;unit_price:number;currency_code:string;is_available:boolean};
export type Lead={id:string;tenant_id:string;full_name:string|null;phone_e164:string;stage:string;source:string;created_at:string};
export type Conversation={id:string;tenant_id:string;lead_id:string;status:string;is_human_takeover:boolean;last_message_at:string|null};
export type Message={id:string;direction:string;sender_type:string;body:string|null;created_at:string;status:string};
