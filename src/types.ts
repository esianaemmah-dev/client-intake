export interface ServiceItem {
  id: string;
  name: string;
  duration_min: number;
  fee_ugx: number;
}

export interface ClinicConfig {
  business_name: string;
  business_type: string;
  location: string;
  timezone: string;
  currency: string;
  owner_phone: string;
  reception_phone: string;
  services: ServiceItem[];
  working_hours: Record<string, string>;
  available_slots: string[];
}

export interface BookingRecord {
  id: string;
  business_name: string;
  client_phone: string;
  client_name: string;
  service_id: string;
  service_name: string;
  duration_min: number;
  fee_ugx: number;
  currency: string;
  slot: string;
  status: 'confirmed' | 'cancelled';
  notes: string;
  source: string;
  rescheduled_from?: string;
  created_at: string;
  updated_at: string;
}

export interface OverviewResponse {
  config: ClinicConfig;
  open_slots: string[];
  whatsapp: {
    mode: 'live' | 'dry-run';
    graph_version: string;
  };
  llm_providers: {
    gemini: boolean;
    groq: boolean;
    openrouter: boolean;
  };
  dedupe_cache_size: number;
}

export interface BookingsResponse {
  business_name: string;
  currency: string;
  total: number;
  available_slots: string[];
  bookings: BookingRecord[];
}

export interface TestIntakeResult {
  ok: boolean;
  from: string;
  message: string;
  route: string;
  llm_provider: string | null;
  reply: string;
  booking: BookingRecord | null;
  whatsapp_result: {
    ok: boolean;
    dryRun: boolean;
    graphVersion?: string;
    recipient?: string;
  };
  owner_notification: {
    ok: boolean;
    dryRun: boolean;
    body?: string;
  } | null;
}

export interface ChatTurn {
  id: string;
  sender: 'client' | 'bot';
  text: string;
  timestamp: string;
  route?: string;
  llmProvider?: string | null;
  dryRun?: boolean;
  ownerNotified?: boolean;
  bookingId?: string;
}
