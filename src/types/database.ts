export type AppTab = 'conversations' | 'catalog' | 'settings';

export type LeadStage =
  | 'ai_active'
  | 'human_takeover'
  | 'qualified'
  | 'quoted'
  | 'closed_won'
  | 'closed_lost'
  | (string & {});

export type MessageRole = 'customer' | 'assistant' | 'agent' | 'system' | (string & {});

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | (string & {});

export interface Tenant {
  id: string;
  name: string;
  industry: string | null;
  sales_persona: string | null;
  max_discount_percent: number;
  currency: string;
  whatsapp_phone_id: string | null;
  whatsapp_access_token: string | null;
  is_active: boolean;
  created_at?: string;
}

export type TenantInsert = Omit<Tenant, 'id' | 'created_at'>;
export type TenantUpdate = Partial<TenantInsert>;

export interface CatalogItem {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  unit_price: number;
  min_qty: number;
  is_available: boolean;
  created_at?: string;
}

export type CatalogItemInsert = Omit<CatalogItem, 'id' | 'created_at'>;
export type CatalogItemUpdate = Partial<Omit<CatalogItemInsert, 'tenant_id'>>;

export interface Lead {
  id: string;
  tenant_id: string;
  customer_phone: string;
  customer_name: string | null;
  stage: LeadStage;
  created_at?: string;
}

export type LeadInsert = Omit<Lead, 'id' | 'created_at'>;
export type LeadUpdate = Partial<Omit<LeadInsert, 'tenant_id'>>;

export interface Message {
  id: string;
  tenant_id: string;
  lead_id: string;
  role: MessageRole;
  content: string;
  created_at: string;
}

export type MessageInsert = Omit<Message, 'id' | 'created_at'>;

export interface QuoteItem {
  catalog_item_id?: string | null;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Quote {
  id: string;
  tenant_id: string;
  lead_id: string;
  items: QuoteItem[];
  subtotal: number;
  discount_percent: number;
  total_price: number;
  status: QuoteStatus;
  created_at: string;
}

export type QuoteInsert = Omit<Quote, 'id' | 'created_at'>;
export type QuoteUpdate = Partial<Omit<QuoteInsert, 'tenant_id' | 'lead_id'>>;

/**
 * Extension contract for the upcoming WhatsApp Webhook + Gemini Sales Agent pipeline.
 */
export interface IncomingWebhookPayload {
  whatsapp_phone_id: string;
  customer_phone: string;
  customer_name?: string | null;
  message_text: string;
  external_message_id?: string;
  received_at: string;
}

export interface AgentContextSnapshot {
  tenant: Pick<
    Tenant,
    'id' | 'name' | 'industry' | 'sales_persona' | 'max_discount_percent' | 'currency' | 'is_active'
  >;
  lead: Lead;
  available_catalog: CatalogItem[];
  recent_messages: Message[];
}
