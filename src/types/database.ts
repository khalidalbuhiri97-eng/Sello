export type AppTab =
  | "overview"
  | "conversations"
  | "leads"
  | "catalog"
  | "quotes"
  | "invoices"
  | "knowledge"
  | "settings"
  | "billing";

export type LeadStage =
  | "new"
  | "discovery"
  | "contacted"
  | "qualified"
  | "quoted"
  | "negotiating"
  | "won"
  | "lost";

export type TenantRole = "owner" | "admin" | "accountant" | "sales" | "manager" | "agent" | "viewer";
export type MessageDirection = "inbound" | "outbound";
export type MessageSender = "customer" | "agent" | "human" | "system";
export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "expired" | "cancelled";

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  account_type: "store" | "partner";
  currency_code: string;
  max_discount_percent: number;
  reply_style: string;
  custom_reply_instructions: string | null;
  industry: string;
  sales_persona: string;
  tone: string;
  payment_terms: string;
  delivery_terms: string;
  default_tax_percent: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export type TenantInsert = Pick<Tenant, "name" | "slug" | "currency_code"> &
  Partial<Pick<Tenant, "account_type" | "industry" | "sales_persona" | "tone" | "max_discount_percent" | "reply_style" | "custom_reply_instructions" | "payment_terms" | "delivery_terms" | "default_tax_percent">>;
export type TenantUpdate = Partial<Omit<Tenant, "id" | "slug" | "created_at" | "updated_at">>;

export interface TenantMember {
  id: string;
  tenant_id: string;
  user_id: string;
  role: TenantRole;
  created_at: string;
}

export interface CatalogItem {
  id: string;
  tenant_id: string;
  sku: string | null;
  name: string;
  description: string | null;
  item_type: "product" | "service";
  unit: string;
  unit_price: number;
  currency_code: string;
  is_available: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
export type CatalogItemInsert = Omit<CatalogItem, "id" | "created_at" | "updated_at">;
export type CatalogItemUpdate = Partial<Omit<CatalogItemInsert, "tenant_id">>;

export interface Lead {
  id: string;
  tenant_id: string;
  full_name: string | null;
  phone_e164: string;
  email: string | null;
  source: string;
  stage: LeadStage;
  notes: string | null;
  assigned_to: string | null;
  intent: string | null;
  lead_score: number;
  created_at: string;
  updated_at: string;
}
export type LeadInsert = Pick<Lead, "tenant_id" | "phone_e164"> &
  Partial<Pick<Lead, "full_name" | "email" | "source" | "stage" | "notes" | "assigned_to" | "intent" | "lead_score">>;
export type LeadUpdate = Partial<Omit<LeadInsert, "tenant_id">>;

export interface Conversation {
  id: string;
  tenant_id: string;
  lead_id: string;
  channel_id: string | null;
  status: string;
  is_human_takeover: boolean;
  takeover_by: string | null;
  takeover_at: string | null;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  tenant_id: string;
  conversation_id: string;
  lead_id: string;
  direction: MessageDirection;
  sender_type: MessageSender;
  body: string | null;
  provider_message_id: string | null;
  status: string;
  payload: Record<string, unknown>;
  created_at: string;
}
export type MessageInsert = Omit<Message, "id" | "created_at">;

export interface QuoteItem {
  id: string;
  tenant_id: string;
  quote_id: string;
  catalog_item_id: string | null;
  item_name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  created_at: string;
}

export interface Quote {
  id: string;
  tenant_id: string;
  lead_id: string;
  quote_number: number;
  status: QuoteStatus;
  currency_code: string;
  subtotal: number;
  requested_discount_percent: number;
  applied_discount_percent: number;
  discount_amount: number;
  tax_percent: number;
  tax_amount: number;
  total: number;
  notes: string | null;
  valid_until: string | null;
  created_by: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface Invoice {
  id: string;
  tenant_id: string;
  invoice_number: string | null;
  supplier_name: string | null;
  issue_date: string | null;
  currency_code: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total: number;
  status: "processing" | "extracted" | "review_required" | "approved" | "rejected" | "failed";
  source: "upload" | "whatsapp" | "api";
  source_file_path: string | null;
  fingerprint: string | null;
  idempotency_key: string | null;
  extracted_data: Record<string, unknown>;
  confidence: number | null;
  overall_confidence: number | null;
  unclear_fields: string[];
  math_audit: Record<string, unknown>;
  needs_human_review: boolean;
  review_notes: string | null;
  created_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeBaseEntry {
  id: string;
  tenant_id: string;
  title: string;
  content: string;
  source_type: "manual" | "file" | "url" | "faq" | "policy";
  metadata: Record<string, unknown>;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface IncomingWebhookPayload {
  whatsapp_phone_id: string;
  customer_phone: string;
  customer_name?: string | null;
  message_text: string;
  external_message_id: string;
  received_at: string;
}

export interface AgentContextSnapshot {
  tenant: Pick<Tenant, "id" | "name" | "industry" | "sales_persona" | "tone" | "max_discount_percent" | "currency_code" | "is_active">;
  lead: Lead;
  available_catalog: CatalogItem[];
  recent_messages: Message[];
  knowledge_base: Pick<KnowledgeBaseEntry, "title" | "content" | "source_type">[];
}
