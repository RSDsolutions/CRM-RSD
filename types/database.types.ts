// =============================================================
// RSD Solutions CRM — Tipos de base de datos
// Fase 1 Estructural: Lead → Demo → Propuesta → Cliente → Proyecto
// =============================================================

// ─── Roles del sistema ────────────────────────────────────────
export type UserRole = 'admin' | 'comercial' | 'tecnico' | 'soporte';

// ─── Nichos Empresariales ─────────────────────────────────────
export type BusinessNiche =
  | 'Clínica / consultorio'
  | 'Distribuidora / mayorista'
  | 'Servicios técnicos en campo'
  | 'Educación / academia'
  | 'Retail multisede'
  | 'Legal / consultoría'
  | 'Automotriz / taller'
  | 'Inmobiliario / construcción'
  | 'Otro';

export const BUSINESS_NICHES: BusinessNiche[] = [
  'Clínica / consultorio',
  'Distribuidora / mayorista',
  'Servicios técnicos en campo',
  'Educación / academia',
  'Retail multisede',
  'Legal / consultoría',
  'Automotriz / taller',
  'Inmobiliario / construcción',
  'Otro',
];

// ─── ENUMs de Leads ───────────────────────────────────────────
export type SoftwareType =
  | 'Web App'
  | 'Mobile App'
  | 'E-commerce'
  | 'ERP/CRM'
  | 'Landing Page'
  | 'Otro';

// Estado completo del lead (incluye valores legacy para compatibilidad)
export type LeadStatus =
  // Flujo nuevo
  | 'Nuevo'
  | 'Contactado'
  | 'Diagnóstico'
  | 'Demo'
  | 'Feedback Demo'
  | 'Cita Agendada'    // legacy: mantener por compatibilidad con leads actuales
  | 'Propuesta'
  | 'Negociación'
  | 'Aprobado'
  | 'Convertido'
  | 'Cerrado-Ganado'   // legacy: mantener por compatibilidad
  | 'Cerrado-Perdido'  // legacy: mantener por compatibilidad
  | 'Perdido';

// Kanban columns: los que se muestran como columnas visibles
export const LEAD_STATUS_KANBAN: LeadStatus[] = [
  'Nuevo',
  'Contactado',
  'Diagnóstico',
  'Demo',
  'Feedback Demo',
  'Propuesta',
  'Negociación',
  'Aprobado',
  'Convertido',
  'Cerrado-Perdido',
];

export type LeadPriority = 'Alta' | 'Media' | 'Baja';

export type LeadSource =
  | 'Facebook Ads'
  | 'Google Ads'
  | 'Instagram Ads'
  | 'Referido'
  | 'Directo'
  | 'Otro';

// ─── Entidad Lead ─────────────────────────────────────────────
export interface Lead {
  id: string;
  company_name: string;
  contact_name: string;
  software_type: SoftwareType;
  interaction_log: string;
  appointment_scheduled: boolean;
  appointment_date: string | null;
  status: LeadStatus;
  assigned_to: string;
  // Fase 2+
  phone?: string | null;
  email?: string | null;
  lead_source?: LeadSource | null;
  priority?: LeadPriority;
  converted_at?: string | null;
  client_id?: string | null;
  assigned_to_user_id?: string | null;
  // Fase B
  legal_name?: string | null;
  tax_id?: string | null;
  city?: string | null;
  province?: string | null;
  website?: string | null;
  social_media?: string | null;
  contact_role?: string | null;
  niche?: BusinessNiche | string | null;
  campaign?: string | null;
  main_need?: string | null;
  problem_description?: string | null;
  current_management_method?: string | null;
  team_size?: string | null;
  reference_budget?: string | null;
  next_action?: string | null;
  next_followup_date?: string | null;
  contact_preference?: string | null;
  is_archived?: boolean;
  // Módulo RSD Advertising (Meta Ads Attribution - solo lectura para asesores)
  source_platform?: string | null;
  source_campaign_id?: string | null;
  source_adset_id?: string | null;
  source_ad_id?: string | null;
  source_form_id?: string | null;
  meta_leadgen_id?: string | null;
  meta_page_id?: string | null;
  meta_created_time?: string | null;
  attribution_status?: 'unattributed' | 'meta_direct' | 'meta_organic' | 'meta_reengaged' | 'manual' | string;
  meta_opt_out?: boolean;
  normalized_email?: string | null;
  normalized_phone?: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Profile (vinculado a auth.users) ─────────────────────────
export interface Profile {
  id: string;           // = auth.users.id
  full_name: string | null;
  role: UserRole;
  email: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Estado de un Cliente ─────────────────────────────────────
export type ClientStatus = 'Activo' | 'Inactivo' | 'Suspendido';

// ─── Entidad Client ───────────────────────────────────────────
export interface Client {
  id: string;
  company_name: string;
  trade_name: string | null;
  tax_id: string | null;
  industry: string | null;
  website: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  country: string;
  status: ClientStatus;
  lead_id: string | null;
  assigned_to: string | null;
  converted_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Entidad ClientContact ────────────────────────────────────
export interface ClientContact {
  id: string;
  client_id: string;
  full_name: string;
  job_title: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  is_primary: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Demo ─────────────────────────────────────────────────────
export type DemoStatus =
  | 'Pendiente'
  | 'Programada'
  | 'Presentada'
  | 'Interesado'
  | 'Solicita cambios'
  | 'No interesado'
  | 'Convertida a proyecto'
  | 'Cancelada';

export type DemoApprovalStatus =
  | 'Borrador'
  | 'Solicitud enviada'
  | 'En revisión'
  | 'Observada / requiere ajustes'
  | 'Reenviada para revisión'
  | 'Aprobada internamente'
  | 'Lista para presentar'
  | 'Presentada al cliente'
  | 'Aceptada por el cliente'
  | 'Rechazada por el cliente'
  | 'Archivada';

export interface Demo {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  name: string;
  software_type: SoftwareType;
  description: string | null;
  objective: string | null;
  demo_url: string | null;
  vercel_url?: string | null;
  github_url?: string | null;
  database_url?: string | null;
  status: DemoStatus;
  approval_status?: DemoApprovalStatus;
  approved_by?: string | null;
  approved_at?: string | null;
  approval_notes?: string | null;
  demo_version?: number;
  dna_version_used?: number | null;
  diagnostic_id?: string | null;
  functional_description?: string | null;
  modules_included?: string | null;
  main_flows?: string | null;
  target_roles?: string | null;
  visual_identity_received?: string | null;
  design_references?: string | null;
  test_data_used?: string | null;
  known_limitations?: string | null;
  acceptance_criteria?: string | null;
  client_feedback_decision?: string | null;
  client_feedback_notes?: string | null;
  client_feedback_date?: string | null;
  agreed_price?: number | null;
  is_installment?: boolean;
  installments_count?: number | null;
  payment_terms_notes?: string | null;
  non_acceptance_reason?: string | null;
  presented_at: string | null;
  scheduled_at?: string | null;
  assigned_to: string | null;
  observations: string | null;
  created_at: string;
  updated_at: string;
  // Joined relations
  leads?: {
    company_name: string;
    contact_name: string;
  } | null;
  demo_files?: DemoFile[];
  ai_usage_windows?: AIUsageWindow[];
}

// ─── DemoFeedback ─────────────────────────────────────────────
export type FeedbackType =
  | 'Comentario'
  | 'Solicitud de cambio'
  | 'Objeción'
  | 'Resultado'
  | 'Confirmación';

export interface DemoFeedback {
  id: string;
  demo_id: string;
  feedback_type: FeedbackType;
  comment: string;
  requested_change: string | null;
  outcome: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Diagnóstico Comercial (Fase C) ───────────────────────────
export interface Diagnostic {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  meeting_id: string | null;
  advisor_id: string | null;
  conducted_by: string | null;
  status: 'Borrador' | 'Completado';
  business_activity: string | null;
  business_model: string | null;
  products_services: string | null;
  team_size: string | null;
  branches: string | null;
  current_tools: string | null;
  digitalization_level: string | null;
  main_problem: string | null;
  secondary_problems: string | null;
  current_workflow: string | null;
  bottlenecks: string | null;
  risks_losses: string | null;
  urgency_priority: string | null;
  expected_outcome: string | null;
  proposed_solution: string | null;
  potential_modules: string | null;
  user_roles: string | null;
  required_integrations: string | null;
  data_migration: string | null;
  restrictions: string | null;
  pending_validation: string | null;
  preliminary_feasibility: string | null;
  technical_risks: string | null;
  client_pending_info: string | null;
  next_action: string | null;
  requires_demo: boolean;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
}

// ─── ADN de la Empresa / Cliente (Fase C) ──────────────────────
export interface CompanyDNA {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  version: number;
  business_name: string;
  industry_niche: string | null;
  business_overview: string | null;
  target_audience: string | null;
  business_model: string | null;
  operational_flow: string | null;
  current_tools: string | null;
  identified_pain_points: string | null;
  desired_modules: string | null;
  required_integrations: string | null;
  visual_identity_notes: string | null;
  design_preferences: string | null;
  reference_systems: string | null;
  constraints_budget: string | null;
  consolidated_context: string | null; // Contexto en Markdown para redacción manual del prompt
  status: 'Preliminar' | 'Confirmado' | 'En validación';
  // Campos enriquecidos del cliente y del diagnóstico
  products_services?: string | null;
  team_size?: string | null;
  branches_locations?: string | null;
  digitalization_level?: string | null;
  secondary_pains?: string | null;
  bottlenecks?: string | null;
  risks_losses?: string | null;
  urgency_priority?: string | null;
  expected_outcome?: string | null;
  proposed_solution?: string | null;
  user_roles?: string | null;
  data_migration_notes?: string | null;
  technical_risks?: string | null;
  contact_person?: string | null;
  contact_role?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  location?: string | null;
  reference_budget?: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Viabilidad del Proyecto (Fase C) ─────────────────────────
export interface FeasibilityReview {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  problem_to_solve: string | null;
  preliminary_scope: string | null;
  estimated_complexity: 'Baja' | 'Media' | 'Alta' | 'Muy Alta';
  required_modules: string | null;
  integrations: string | null;
  external_dependencies: string | null;
  technical_risks: string | null;
  operational_risks: string | null;
  estimated_timeline: string | null;
  preliminary_price_range: string | null;
  technical_notes: string | null;
  commercial_notes: string | null;
  recommendation: 'Viable' | 'Viable con condiciones' | 'Requiere más información' | 'No viable';
  robinson_decision: string | null;
  conditions_justification: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Archivos de Demo (.md) (Fase C) ──────────────────────────
export interface DemoFile {
  id: string;
  demo_id: string;
  file_name: string;
  file_type: string;
  file_content: string | null;
  file_size_bytes: number;
  is_required_by_robinson: boolean;
  status: 'Requerido' | 'Recibido' | 'Revisado' | 'Observado' | 'Aprobado';
  robinson_observations: string | null;
  version: number;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Registro de Uso de IA / Tokens de Demo (Fase C) ──────────
export interface AIUsageWindow {
  id: string;
  demo_id: string;
  advisor_id: string;
  provider: string;
  model: string | null;
  window_number: number;
  window_duration_hours: number;
  window_start_time: string;
  window_end_time: string | null;
  percentage_consumed: number; // 0 a 100
  work_summary: string;
  notes: string | null;
  robinson_reviewed: boolean;
  robinson_notes: string | null;
  created_at: string;
  updated_at: string;
}


// ─── Proposal ─────────────────────────────────────────────────
export type ProposalStatus =
  | 'Borrador'
  | 'Enviada'
  | 'Vista'
  | 'En negociación'
  | 'Aceptada'
  | 'Rechazada'
  | 'Vencida'
  | 'Cancelada';

export interface Proposal {
  id: string;
  proposal_number: string | null;
  lead_id: string | null;
  demo_id: string | null;
  client_id: string | null;
  title: string;
  description: string | null;
  scope: string | null;
  price: number | null;
  discount: number;
  total: number | null;
  currency: string;
  base_amount?: number;
  extras_amount?: number;
  tax_rate?: number;
  tax_amount?: number;
  monthly_maintenance?: number;
  estimated_delivery_weeks?: number;
  commercial_terms?: string | null;
  robinson_approval_status?: 'Borrador' | 'Pendiente aprobación' | 'Aprobada por Robinson' | 'Rechazada';
  approved_by?: string | null;
  approved_at?: string | null;
  proposal_version?: number;
  valid_until: string | null;
  status: ProposalStatus;
  rejection_reason: string | null;
  document_url: string | null;
  notes: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Project ──────────────────────────────────────────────────
export type ProjectStatus =
  | 'Pendiente de inicio'
  | 'Planificaci\u00f3n'
  | 'Dise\u00f1o'
  | 'Desarrollo'
  | 'Pruebas internas'
  | 'Cancelado'
  | 'Completado';

export interface Project {
  id: string;
  project_code: string | null;
  name: string;
  description: string | null;
  scope: string | null;
  client_id: string;
  proposal_id: string | null;
  demo_id: string | null;
  software_type: SoftwareType | null;
  price: number | null;
  currency: string;
  status: ProjectStatus;
  start_date: string | null;
  estimated_delivery_date: string | null;
  actual_delivery_date: string | null;
  production_url: string | null;
  repository_url: string | null;
  assigned_to: string | null;
  commercial_advisor_id?: string | null;
  technical_director_id?: string | null;
  has_blocker?: boolean;
  active_blocker?: string | null;
  scope_version?: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  milestones?: ProjectMilestone[];
  scope_changes?: ScopeChangeRequest[];
}

// ─── Hitos de Proyecto (Fase D) ───────────────────────────────
export interface ProjectMilestone {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  target_date: string;
  completed_date: string | null;
  status: 'Pendiente' | 'En progreso' | 'Completado' | 'Atrasado';
  order_index: number;
  created_at: string;
  updated_at: string;
}

// ─── Control de Cambios de Alcance (Fase D) ───────────────────
export interface ScopeChangeRequest {
  id: string;
  project_id: string;
  change_code: string;
  requested_by: string | null;
  description: string;
  reason: string;
  expected_benefit: string | null;
  affected_modules: string | null;
  technical_impact: string | null;
  schedule_impact_days: number;
  commercial_impact_amount: number;
  status: 'Solicitado' | 'En evaluación' | 'Pendiente aprobación interna' | 'Aprobado por Robinson' | 'Aprobado por cliente' | 'Rechazado' | 'Implementado';
  robinson_decision: string | null;
  robinson_notes: string | null;
  client_acceptance_date: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Entidad AuditLog ─────────────────────────────────────────
export interface AuditLog {
  id: string;
  table_name: string;
  record_id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  changed_fields: string[] | null;
  user_id: string | null;
  user_email: string | null;
  created_at: string;
}

// \u2500\u2500\u2500 ProjectDelivery \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
export type DeliveryStatus =
  | 'Pendiente revisi\u00f3n'
  | 'En revisi\u00f3n'
  | 'Aceptada'
  | 'Rechazada'
  | 'Aceptada con observaciones';

export interface ProjectDelivery {
  id: string;
  project_id: string;
  delivery_number: number;
  title: string;
  description: string | null;
  version: string | null;
  status: DeliveryStatus;
  delivery_url: string | null;
  repository_url: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// \u2500\u2500\u2500 ProjectAcceptance \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
export type AcceptanceStatus =
  | 'Aceptada'
  | 'Aceptada con observaciones'
  | 'Rechazada';

export interface ProjectAcceptance {
  id: string;
  project_id: string;
  delivery_id: string | null;
  status: AcceptanceStatus;
  accepted_by_client_name: string | null;
  observations: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// \u2500\u2500\u2500 Payment \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
export type PaymentType = 'Anticipo' | 'Hito' | 'Saldo final' | '\u00danico';
export type PaymentStatus = 'Pendiente' | 'Registrado' | 'Confirmado' | 'Rechazado' | 'Anulado';

export interface Payment {
  id: string;
  project_id: string;
  proposal_id: string | null;
  client_id: string;
  amount: number;
  currency: string;
  payment_type: PaymentType;
  status: PaymentStatus;
  payment_date: string | null;
  payment_method: string | null;
  reference: string | null;
  receipt_url: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// \u2500\u2500\u2500 MaintenanceContract \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
export type MaintenanceType = 'Incluido' | 'Renovaci\u00f3n';
export type MaintenanceStatus = 'Pendiente' | 'Activo' | 'Por vencer' | 'Vencido' | 'Renovado' | 'Cancelado';

export interface MaintenanceContract {
  id: string;
  project_id: string;
  client_id: string;
  payment_id: string | null;
  type: MaintenanceType;
  status: MaintenanceStatus;
  start_date: string | null;
  end_date: string | null;
  duration_months: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// \u2500\u2500\u2500 MaintenanceEvent \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
export type MaintenanceEventType = 'Soporte' | 'Correcci\u00f3n' | 'Preventivo' | 'Incidencia' | 'Otro';
export type MaintenanceEventStatus = 'Abierto' | 'En progreso' | 'Resuelto' | 'Cerrado';
export type PriorityLevel = 'Alta' | 'Media' | 'Baja';

export interface MaintenanceEvent {
  id: string;
  maintenance_contract_id: string;
  type: MaintenanceEventType;
  title: string;
  description: string | null;
  status: MaintenanceEventStatus;
  priority: PriorityLevel;
  resolved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// \u2500\u2500\u2500 Renewal \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
export type RenewalStatus = 'Contactar' | 'Propuesta enviada' | 'En negociaci\u00f3n' | 'Renovado' | 'No renovado';

export interface Renewal {
  id: string;
  client_id: string;
  project_id: string | null;
  maintenance_contract_id: string | null;
  status: RenewalStatus;
  renewal_date_target: string | null;
  amount: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Actividades y Seguimiento (Fase B) ────────────────────────
export type ActivityType =
  | 'Llamada'
  | 'WhatsApp'
  | 'Correo'
  | 'Reunión'
  | 'Diagnóstico'
  | 'Presentación demo'
  | 'Seguimiento propuesta'
  | 'Seguimiento proyecto'
  | 'Seguimiento satisfacción'
  | 'Renovación'
  | 'Referido'
  | 'Nota interna'
  | 'Otro';

export type ActivityStatus = 'Planificada' | 'Realizada' | 'Cancelada' | 'Reprogramada';
export type ActivityVisibility = 'Interno' | 'Compartible';

export interface Activity {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  project_id: string | null;
  activity_type: ActivityType;
  activity_date: string;
  user_id: string | null;
  summary: string;
  result: string | null;
  next_step: string | null;
  next_followup_date: string | null;
  visibility: ActivityVisibility;
  status: ActivityStatus;
  created_at: string;
  updated_at: string;
  // Joined relation
  profiles?: {
    full_name: string | null;
    email: string | null;
  } | null;
}

// ─── Tareas Globales y Vinculadas (Fase B) ─────────────────────
export type TaskPriority = 'Baja' | 'Media' | 'Alta' | 'Crítica';
export type TaskStatus = 'Pendiente' | 'En progreso' | 'Bloqueada' | 'Completada' | 'Cancelada';
export type TaskCategory = 'Comercial' | 'Técnica' | 'Administrativa' | 'Soporte';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  assigned_to: string | null;
  created_by: string | null;
  due_date: string | null;
  lead_id: string | null;
  client_id: string | null;
  project_id: string | null;
  completed_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
  // Joined relations
  assigned_profile?: {
    full_name: string | null;
    email: string | null;
  } | null;
  leads?: {
    company_name: string;
    contact_name: string;
  } | null;
}

// ─── Agenda y Disponibilidad (Fase B) ─────────────────────────
export interface WeeklySchedule {
  id: string;
  user_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  created_at: string;
  updated_at: string;
}

export type SlotType =
  | 'Diagnóstico'
  | 'Presentación Demo'
  | 'General'
  | 'Bloqueo Personal'
  | 'Reunión Interna';

export interface AvailabilityBlock {
  id: string;
  user_id: string;
  title: string;
  slot_type: SlotType;
  start_time: string;
  end_time: string;
  is_available: boolean;
  is_all_day?: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type MeetingType =
  | 'Diagnóstico'
  | 'Presentación de Demo'
  | 'Revisión de Propuesta'
  | 'Seguimiento'
  | 'Reunión de Proyecto'
  | 'Soporte'
  | 'Otro';

export type MeetingModality = 'Virtual' | 'Presencial';
export type MeetingStatus =
  | 'Solicitada'
  | 'Confirmada'
  | 'Realizada'
  | 'No asistió'
  | 'Cancelada'
  | 'Reprogramada';

export interface Meeting {
  id: string;
  title: string;
  meeting_type: MeetingType;
  host_id: string;
  advisor_id: string;
  lead_id: string | null;
  client_id: string | null;
  project_id: string | null;
  start_time: string;
  end_time: string;
  modality: MeetingModality;
  meeting_url: string | null;
  location: string | null;
  status: MeetingStatus;
  objective: string | null;
  notes: string | null;
  result: string | null;
  next_steps: string | null;
  created_at: string;
  updated_at: string;
  // Joined relations
  host_profile?: {
    full_name: string | null;
    email: string | null;
  } | null;
  advisor_profile?: {
    full_name: string | null;
    email: string | null;
  } | null;
  leads?: {
    company_name: string;
    contact_name: string;
    phone: string | null;
  } | null;
}

// ─── Control de Calidad (QA) (Fase E) ─────────────────────────
export type QATestStatus = 'Pendiente' | 'Aprobado' | 'Fallido' | 'Bloqueado';

export interface QATestCase {
  id: string;
  project_id: string;
  module_name: string;
  test_case_title: string;
  description: string | null;
  expected_result: string;
  actual_result: string | null;
  status: QATestStatus;
  evidence_url: string | null;
  responsible_id: string | null;
  executed_at: string | null;
  observations: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Sesión de Capacitación (Fase E) ──────────────────────────
export interface TrainingSession {
  id: string;
  project_id: string;
  client_id: string;
  session_date: string;
  modality: 'Virtual' | 'Presencial';
  attendees: string;
  topics_covered: string;
  delivered_materials: string | null;
  client_questions: string | null;
  pending_items: string | null;
  instructor_id: string | null;
  client_confirmed: boolean;
  confirmation_notes: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Tickets de Soporte e Incidencias (Fase E) ─────────────────
export type SupportTicketCategory =
  | 'Error en sistema'
  | 'Consulta técnica'
  | 'Solicitud de mejora'
  | 'Fallo de acceso'
  | 'Otro';

export type SupportTicketPriority = 'Baja' | 'Media' | 'Alta' | 'Crítica';
export type SupportTicketStatus = 'Abierto' | 'En diagnóstico' | 'En resolución' | 'Resuelto' | 'Cerrado';

export interface SupportTicket {
  id: string;
  ticket_code: string;
  client_id: string;
  project_id: string | null;
  requester_name: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  impact: string;
  description: string;
  evidence_url: string | null;
  assigned_to: string | null;
  status: SupportTicketStatus;
  diagnosis: string | null;
  solution: string | null;
  resolved_at: string | null;
  client_confirmed: boolean;
  commercial_followup_notes: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  clients?: {
    company_name: string;
  } | null;
}

// ─── Oportunidades Perdidas y Recuperación (Fase E) ───────────
export type RecoveryStatus = 'En espera' | 'En reactivación' | 'Recuperado' | 'Definitivamente perdido';

export interface LostOpportunity {
  id: string;
  lead_id: string;
  loss_reason: string;
  stage_lost: string;
  competitor_chosen: string | null;
  main_objection: string | null;
  price_or_scope_reason: string | null;
  loss_date: string;
  responsible_id: string | null;
  recovery_attempts_count: number;
  last_recovery_date: string | null;
  next_reactivation_date: string | null;
  do_not_contact: boolean;
  recovery_status: RecoveryStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  leads?: {
    company_name: string;
    contact_name: string;
    phone: string | null;
  } | null;
}

// ─── Referidos y Alianzas (Fase E) ────────────────────────────
export type ReferralStatus = 'Registrado' | 'En contacto' | 'En negociación' | 'Convertido a cliente' | 'Descartado';

export interface Referral {
  id: string;
  referrer_client_id: string | null;
  referred_name: string;
  referred_company: string | null;
  referred_phone: string | null;
  referred_email: string | null;
  advisor_id: string | null;
  status: ReferralStatus;
  incentive_authorized: boolean;
  incentive_details: string | null;
  followup_notes: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  referrer_client?: {
    company_name: string;
  } | null;
}

// ─── Notificaciones Internas (Fase F) ─────────────────────────
export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  link_url: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}



// =============================================================
// MÓDULO RSD ADVERTISING — Meta Ads, Webhooks & CAPI para CRM
// =============================================================

export type MetaConnectionMode = 'oauth' | 'system_user';
export type MetaConnectionStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'revoked'
  | 'disconnected'
  | 'error';

/** Proyección pública segura de meta_connections (NUNCA incluye tokens cifrados) */
export interface MetaConnectionPublic {
  id: string;
  workspace_key: string;
  connection_mode: MetaConnectionMode;
  meta_app_id: string;
  meta_user_id: string | null;
  meta_user_name: string | null;
  business_id: string | null;
  business_name: string | null;
  token_type: string;
  granted_scopes: string[];
  token_expires_at: string | null;
  data_access_expires_at: string | null;
  last_verified_at: string | null;
  status: MetaConnectionStatus;
  last_error_code: string | null;
  last_error_message: string | null;
  connected_by: string | null;
  disconnected_at: string | null;
  created_at: string;
  updated_at: string;
}

export type MetaAssetType = 'page' | 'instagram_account' | 'dataset';

/** Proyección pública segura de meta_assets (NUNCA incluye access_token_encrypted) */
export interface MetaAssetPublic {
  id: string;
  workspace_key: string;
  connection_id: string;
  asset_type: MetaAssetType;
  meta_asset_id: string;
  name: string;
  category: string | null;
  is_selected: boolean;
  webhook_subscribed: boolean;
  webhook_subscribed_fields: string[];
  metadata: Record<string, unknown>;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaAdAccount {
  id: string;
  workspace_key: string;
  connection_id: string;
  meta_ad_account_id: string;
  account_numeric_id: string;
  name: string;
  account_status: number | null;
  currency: string;
  timezone_name: string | null;
  timezone_offset_hours: number | null;
  is_selected: boolean;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaCampaign {
  id: string;
  workspace_key: string;
  ad_account_id: string;
  meta_campaign_id: string;
  name: string;
  objective: string | null;
  status: string | null;
  effective_status: string | null;
  buying_type: string | null;
  daily_budget: number | null;
  lifetime_budget: number | null;
  budget_remaining: number | null;
  meta_created_time: string | null;
  meta_updated_time: string | null;
  start_time: string | null;
  stop_time: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaAdSet {
  id: string;
  workspace_key: string;
  ad_account_id: string;
  campaign_id: string | null;
  meta_adset_id: string;
  meta_campaign_id: string;
  name: string;
  status: string | null;
  effective_status: string | null;
  optimization_goal: string | null;
  billing_event: string | null;
  daily_budget: number | null;
  lifetime_budget: number | null;
  targeting_summary: Record<string, unknown>;
  start_time: string | null;
  end_time: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaAd {
  id: string;
  workspace_key: string;
  ad_account_id: string;
  campaign_id: string | null;
  adset_id: string | null;
  meta_ad_id: string;
  meta_adset_id: string;
  meta_campaign_id: string;
  name: string;
  status: string | null;
  effective_status: string | null;
  creative_id: string | null;
  creative_summary: Record<string, unknown>;
  meta_form_id: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaForm {
  id: string;
  workspace_key: string;
  page_asset_id: string | null;
  meta_page_id: string;
  meta_form_id: string;
  name: string | null;
  status: string | null;
  locale: string | null;
  questions: Array<Record<string, unknown>>;
  leads_count_meta: number | null;
  is_active: boolean;
  last_backfill_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaInsightDaily {
  id: string;
  workspace_key: string;
  ad_account_id: string;
  entity_level: 'account' | 'campaign' | 'adset' | 'ad';
  meta_entity_id: string;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_ad_id: string | null;
  date_start: string;
  date_stop: string;
  currency: string;
  impressions: number;
  reach: number;
  frequency: number;
  spend: number;
  clicks: number;
  inline_link_clicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  meta_leads_count: number;
  meta_form_submissions_count: number;
  actions: Array<{ action_type: string; value: string }>;
  cost_per_action_type: Array<{ action_type: string; value: string }>;
  last_synced_at: string;
}

export type MetaWebhookStatus =
  | 'received'
  | 'processing'
  | 'processed'
  | 'duplicate'
  | 'retry_pending'
  | 'failed';

export interface MetaWebhookEvent {
  id: string;
  workspace_key: string;
  event_object: string;
  field: string;
  meta_page_id: string | null;
  meta_leadgen_id: string | null;
  meta_form_id: string | null;
  meta_ad_id: string | null;
  idempotency_key: string;
  signature_valid: boolean;
  status: MetaWebhookStatus;
  attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  processed_at: string | null;
  received_at: string;
}

export type MetaLeadMatchType =
  | 'new_lead'
  | 'existing_lead_email'
  | 'existing_lead_phone'
  | 'existing_client'
  | 'duplicate_leadgen';

export interface MetaLeadSubmission {
  id: string;
  workspace_key: string;
  webhook_event_id: string | null;
  lead_id: string | null;
  client_id: string | null;
  meta_leadgen_id: string;
  meta_page_id: string | null;
  meta_form_id: string | null;
  meta_campaign_id: string | null;
  meta_campaign_name: string | null;
  meta_adset_id: string | null;
  meta_adset_name: string | null;
  meta_ad_id: string | null;
  meta_ad_name: string | null;
  platform: string | null;
  is_organic: boolean;
  meta_created_time: string | null;
  raw_field_data: Array<{ name: string; values: string[] }>;
  normalized_data: Record<string, unknown>;
  match_type: MetaLeadMatchType;
  is_duplicate: boolean;
  pii_anonymized_at: string | null;
  created_at: string;
}

export interface MetaFunnelStage {
  id: string;
  workspace_key: string;
  crm_status: string;
  stage_group_key: string;
  display_name: string;
  meta_event_name: string;
  stage_order: number;
  is_enabled: boolean;
  send_value: boolean;
  allow_repeat: boolean;
  max_days_from_lead: number;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaCapiSettings {
  id: string;
  workspace_key: string;
  dataset_id: string | null;
  lead_event_source: string;
  is_enabled: boolean;
  test_mode: boolean;
  test_event_code: string | null;
  send_hashed_pii: boolean;
  campaigns_sync_interval_min: number;
  insights_sync_interval_min: number;
  backfill_interval_min: number;
  max_daily_budget_usd?: number;
  max_lifetime_budget_usd?: number;
  target_cpl_usd?: number;
  allow_meta_writes?: boolean;
  updated_by: string | null;
  updated_at: string;
}

export type MetaConversionStatus =
  | 'internal_recorded'
  | 'pending'
  | 'processing'
  | 'sent'
  | 'accepted'
  | 'retry_pending'
  | 'rejected_permanent'
  | 'skipped_ineligible';

export interface MetaConversionEvent {
  id: string;
  workspace_key: string;
  lead_id: string;
  stage_id: string | null;
  stage_group_key: string;
  crm_status: string;
  meta_event_name: string;
  event_id: string;
  meta_leadgen_id: string | null;
  dataset_id: string | null;
  event_time: string;
  event_value: number | null;
  event_currency: string;
  status: MetaConversionStatus;
  ineligible_reason: string | null;
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_attempt_at: string | null;
  accepted_at: string | null;
  last_http_status: number | null;
  last_error_code: string | null;
  last_error_message: string | null;
  last_meta_response: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  leads?: {
    company_name: string;
    contact_name: string;
    status: string;
    assigned_to: string;
  } | null;
}

export interface MetaEventLog {
  id: string;
  conversion_event_id: string;
  attempt_number: number;
  request_payload_sanitized: Record<string, unknown>;
  http_status: number | null;
  response_body: Record<string, unknown> | null;
  fbtrace_id: string | null;
  is_transient_error: boolean | null;
  error_message: string | null;
  duration_ms: number | null;
  created_at: string;
}

export interface MetaSyncLog {
  id: string;
  workspace_key: string;
  job_type:
    | 'campaigns'
    | 'insights_recent'
    | 'insights_historical'
    | 'lead_backfill'
    | 'token_health'
    | 'capi_worker'
    | 'assets';
  trigger_source: 'cron' | 'manual' | 'webhook';
  ad_account_id: string | null;
  status: 'running' | 'success' | 'partial' | 'failed' | 'rate_limited';
  records_fetched: number;
  records_upserted: number;
  buc_usage: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  triggered_by: string | null;
}

export interface MetaAdvisorRotation {
  profile_id: string;
  workspace_key: string;
  is_active: boolean;
  rotation_order: number;
  weight: number;
  assigned_count: number;
  last_assigned_at: string | null;
  updated_at: string;
  profiles?: {
    id: string;
    full_name: string | null;
    email: string | null;
    role: UserRole;
  } | null;
}

export interface MetaCampaignAttributionRow {
  id: string;
  ad_account_id: string;
  meta_campaign_id: string;
  name: string;
  objective: string | null;
  status: string | null;
  effective_status: string | null;
  daily_budget: number | null;
  lifetime_budget: number | null;
  last_synced_at: string | null;
  meta_spend: number;
  meta_impressions: number;
  meta_reach: number;
  meta_clicks: number;
  meta_leads: number;
  crm_leads: number;
  crm_contacted: number;
  crm_qualified: number;
  crm_demos: number;
  crm_proposals: number;
  crm_clients: number;
  crm_contracted_revenue: number;
  crm_collected_revenue: number;
}

export interface MetaCronJobStatusItem {
  jobname: string;
  schedule: string;
  active: boolean;
  last_status: string | null;
  last_run_at: string | null;
  last_return_message: string | null;
}

export interface MetaSupabaseCronStatus {
  configured: boolean;
  app_base_url: string | null;
  has_cron_secret: boolean;
  active_jobs_count: number;
  jobs: MetaCronJobStatusItem[];
  detected_app_base_url: string | null;
  error?: string;
}

export type MetaMarketingStrategyStatus =
  | 'Borrador'
  | 'Activa'
  | 'En prueba'
  | 'Pausada'
  | 'Completada'
  | 'Archivada';

export interface MetaMarketingStrategy {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  ide_slug?: string | null;
  title: string;
  service_line: string;
  status: MetaMarketingStrategyStatus;
  objective: string;
  priority: 'Alta' | 'Media' | 'Baja';
  target_audience: string | null;
  value_proposition: string | null;
  hooks_and_copies: string | null;
  hypothesis: string | null;
  learnings: string | null;
  monthly_budget_usd: number | null;
  target_cpl_usd: number | null;
  linked_meta_campaign_ids: string[];
  owner_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type MetaSuggestionSource = 'auto_engine' | 'manual' | 'advisor';
export type MetaSuggestionCategory =
  | 'presupuesto'
  | 'pausa'
  | 'activacion'
  | 'creativo'
  | 'segmentacion'
  | 'embudo'
  | 'estrategia';
export type MetaSuggestionSeverity = 'critica' | 'alta' | 'media' | 'info';
export type MetaSuggestionActionType =
  | 'pause_campaign'
  | 'activate_campaign'
  | 'update_campaign_budget'
  | 'pause_adset'
  | 'activate_adset'
  | 'update_adset_budget'
  | 'pause_ad'
  | 'activate_ad'
  | 'create_campaign_draft'
  | 'manual_note';
export type MetaSuggestionStatus = 'pending' | 'approved' | 'applied' | 'dismissed';

export interface MetaMarketingSuggestion {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  strategy_id: string | null;
  source: MetaSuggestionSource;
  category: MetaSuggestionCategory;
  severity: MetaSuggestionSeverity;
  title: string;
  rationale: string;
  recommended_action_type: MetaSuggestionActionType;
  target_entity_type: 'campaign' | 'adset' | 'ad' | 'strategy' | 'account' | null;
  target_meta_id: string | null;
  target_entity_name: string | null;
  action_payload: Record<string, unknown>;
  metrics_snapshot: Record<string, unknown>;
  dedupe_key: string | null;
  status: MetaSuggestionStatus;
  decision_notes: string | null;
  created_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaWriteAuditLog {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  actor_user_id: string | null;
  ad_account_id: string | null;
  suggestion_id: string | null;
  action_type: string;
  entity_type: string;
  target_meta_id: string | null;
  entity_name: string | null;
  before_state: Record<string, unknown>;
  after_state: Record<string, unknown>;
  meta_response: Record<string, unknown>;
  status: 'succeeded' | 'failed';
  error_message: string | null;
  created_at: string;
}

// ─── Centro de Marketing IA (IDE → CRM Web Hub) ──────────────
export type MarketingHubSectionKey =
  | 'panorama'
  | 'estrategia'
  | 'mercado'
  | 'creativos'
  | 'experimentos'
  | 'reportes'
  | 'operaciones';

export type MarketingHubDocStatus =
  | 'borrador'
  | 'en_revision'
  | 'aprobado'
  | 'activo'
  | 'archivado';

export interface MarketingHubHighlight {
  label: string;
  value: string;
  helper?: string;
  tone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'purple' | 'slate';
}

export interface MarketingHubDocument {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  slug: string;
  section_key: MarketingHubSectionKey;
  title: string;
  subtitle: string | null;
  summary: string | null;
  source_path: string | null;
  version_label: string;
  status: MarketingHubDocStatus;
  owner_agent: string | null;
  highlights: MarketingHubHighlight[];
  structured_data: Record<string, unknown>;
  content_markdown: string;
  content_hash: string | null;
  display_order: number;
  last_synced_at: string;
  synced_from: string;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MarketingHubSyncRun {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  sync_source: string;
  release_label: string | null;
  notes: string | null;
  docs_upserted: number;
  strategies_upserted: number;
  suggestions_upserted: number;
  changed_slugs: string[];
  status: 'succeeded' | 'failed';
  error_message: string | null;
  created_at: string;
}

export interface MarketingCreativeAsset {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  slot_code: string;
  ad_group_code: string;
  ad_format: 'carousel_slide' | 'single_image' | 'video' | 'custom';
  media_type: 'image' | 'video';
  slide_order: number;
  title: string;
  dimensions_hint: string | null;
  storage_path: string;
  public_url: string;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  filename: string;
  mime_type: string;
  file_size_bytes: number;
  meta_image_hash: string | null;
  meta_image_url: string | null;
  meta_video_id: string | null;
  meta_synced_at: string | null;
  notes: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Contenido Orgánico (Facebook Page + Instagram Business) ──
export type OrganicChannel = 'facebook' | 'instagram' | 'both';
export type OrganicFormat = 'text' | 'single_image' | 'carousel' | 'reel_video';
export type OrganicPostStatus =
  | 'borrador'
  | 'listo'
  | 'programado'
  | 'publicado'
  | 'parcial'
  | 'error'
  | 'archivado';

export interface OrganicMediaItem {
  url: string;
  media_type: 'image' | 'video';
  filename?: string | null;
  storage_path?: string | null;
  asset_id?: string | null;
}

export interface OrganicContentPillar {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  code: string;
  name: string;
  description: string;
  target_share_pct: number;
  objective: string;
  tone_guidelines: string | null;
  example_hooks: string[];
  color_token: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrganicPost {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  post_code: string | null;
  pillar_id: string | null;
  pillar_code: string | null;
  title: string;
  channel: OrganicChannel;
  format: OrganicFormat;
  status: OrganicPostStatus;
  target_vertical: string | null;
  week_number: number | null;
  day_slot: string | null;
  hook: string | null;
  caption: string;
  hashtags: string | null;
  cta_text: string | null;
  visual_brief: string | null;
  video_script: string | null;
  media_items: OrganicMediaItem[];
  link_url: string | null;
  scheduled_for: string | null;
  published_at: string | null;
  fb_post_id: string | null;
  fb_permalink: string | null;
  fb_publish_error: string | null;
  ig_media_id: string | null;
  ig_permalink: string | null;
  ig_publish_error: string | null;
  metrics_snapshot: Record<string, unknown>;
  source: 'ide_strategy' | 'crm_manual';
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrganicSocialSnapshot {
  id: string;
  workspace_key: string;
  organization_id: string | null;
  platform: 'facebook' | 'instagram';
  external_post_id: string;
  organic_post_id: string | null;
  media_type: string | null;
  caption_preview: string | null;
  permalink: string | null;
  thumbnail_url: string | null;
  published_at: string | null;
  likes_count: number;
  comments_count: number;
  shares_count: number;
  reach_count: number | null;
  impressions_count: number | null;
  saved_count: number | null;
  raw_metrics: Record<string, unknown>;
  last_synced_at: string;
  created_at: string;
  updated_at: string;
}

// ─── WhatsApp Business Cloud API + Coexistencia + CAPI ───────
export type WhatsAppAccountMode = 'test_sandbox' | 'cloud_api' | 'coexistence';
export type WhatsAppConversationStatus = 'abierta' | 'resuelta' | 'archivada';
export type WhatsAppMessageDirection = 'inbound' | 'outbound' | 'outbound_echo';
export type WhatsAppMessageSource = 'customer' | 'crm' | 'mobile_app_echo' | 'system';
export type WhatsAppMessageStatus = 'received' | 'sent' | 'delivered' | 'read' | 'failed';

export interface WhatsAppAccountPublic {
  id: string;
  workspace_key: string;
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string;
  verified_name: string | null;
  mode: WhatsAppAccountMode;
  capi_dataset_id: string | null;
  embedded_config_id: string | null;
  has_custom_token: boolean;
  is_default: boolean;
  is_active: boolean;
  webhook_subscribed: boolean;
  quality_rating: string | null;
  last_synced_at: string | null;
  created_at: string;
}

export interface WhatsAppConversation {
  id: string;
  workspace_key: string;
  account_id: string;
  lead_id: string | null;
  wa_id: string;
  profile_name: string | null;
  last_message_preview: string | null;
  last_message_at: string;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  unread_count: number;
  status: WhatsAppConversationStatus;
  is_from_ctwa_ad: boolean;
  ctwa_clid: string | null;
  referral_ad_id: string | null;
  referral_source_id: string | null;
  referral_headline: string | null;
  referral_source_url: string | null;
  service_window_until: string | null;
  free_entry_window_until: string | null;
  created_at: string;
  updated_at: string;
  leads?: {
    id: string;
    company_name: string;
    contact_name: string;
    status: string;
    lead_source: string | null;
  } | null;
}

export interface WhatsAppMessage {
  id: string;
  workspace_key: string;
  conversation_id: string;
  account_id: string;
  wa_message_id: string;
  direction: WhatsAppMessageDirection;
  source: WhatsAppMessageSource;
  message_type: string;
  body_text: string | null;
  media_id: string | null;
  media_mime_type: string | null;
  media_caption: string | null;
  status: WhatsAppMessageStatus;
  error_message: string | null;
  sent_by: string | null;
  wa_timestamp: string;
  created_at: string;
}

export interface WhatsAppCapiEvent {
  id: string;
  conversation_id: string | null;
  lead_id: string | null;
  event_id: string;
  event_name: string;
  ctwa_clid: string;
  dataset_id: string;
  value_usd: number | null;
  currency: string;
  status: 'queued' | 'sent' | 'failed';
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
}
