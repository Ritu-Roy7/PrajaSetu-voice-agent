export type LanguagePreference = 'auto' | 'te' | 'en';

export type ActiveView = 'voice' | 'services' | 'portals' | 'checklist';

export type ServiceCategory = 'certificates' | 'schemes' | 'problems' | 'departments';

export type DiscomCode = 'APEPDCL' | 'APCPDCL' | 'APSPDCL';

export type VoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'reconnecting'
  | 'error';

export type VoicePersona = 'Zephyr' | 'Kore' | 'Puck' | 'Charon';

export interface APDistrict {
  id: string;
  name: string;
  teluguName: string;
  region: 'Coastal North' | 'Godavari' | 'Central AP' | 'Rayalaseema';
  discom: DiscomCode;
  discomUrl: string;
  discomHelpline: string;
}

export interface ServiceCatalogItem {
  id: string;
  category: ServiceCategory;
  titleEn: string;
  titleTe: string;
  departmentEn: string;
  departmentTe: string;
  officeEn: string;
  officeTe: string;
  portalName: string;
  portalUrl: string;
  onlineAvailable: boolean;
  summaryEn: string;
  summaryTe: string;
  starterPromptEn: string;
  starterPromptTe: string;
  estimatedDays?: string;
}

export interface OfficialPortalItem {
  id: string;
  name: string;
  teluguName: string;
  category: 'certificates' | 'schemes' | 'land' | 'electricity' | 'grievance' | 'local';
  department: string;
  departmentTe: string;
  url: string;
  helpline?: string;
  descriptionEn: string;
  descriptionTe: string;
  discom?: DiscomCode;
}

export interface GuideDocumentItem {
  name: string;
  whyNeeded: string;
  whereToObtain: string;
  checked: boolean;
}

export interface ServiceGuide {
  id: string;
  serviceTitle: string;
  department: string;
  whyThisDepartment: string;
  officeToApproach: string;
  documents: GuideDocumentItem[];
  steps: string[];
  onlinePortal: {
    available: boolean;
    name: string;
    url: string;
    notes: string;
  };
  helpline: string;
  disclaimer?: string;
  language: 'te' | 'en';
  districtName?: string;
  createdAt: string;
}

export interface CitationSource {
  title?: string;
  url: string;
}

export interface ConversationMessage {
  id: string;
  mode: 'voice' | 'text';
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  citations?: CitationSource[];
  attachedGuideId?: string;
  isStreaming?: boolean;
}

export type ChecklistStatus = 'not_started' | 'in_progress' | 'ready' | 'submitted';

export type ChecklistItemKind = 'document' | 'step' | 'custom';

export interface ChecklistItem {
  id: string;
  text: string;
  kind: ChecklistItemKind;
  note?: string;
  checked: boolean;
  completedAt?: string;
  userAdded?: boolean;
}

export interface TrackedChecklist {
  id: string;
  title: string;
  language: 'te' | 'en';
  department?: string;
  officeToApproach?: string;
  portalName?: string;
  portalUrl?: string;
  helpline?: string;
  districtName?: string;
  status: ChecklistStatus;
  referenceNumber?: string;
  notes?: string;
  source: 'manual' | 'voice' | 'text' | 'services';
  items: ChecklistItem[];
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
}

export type ActivityType =
  | 'created'
  | 'checked'
  | 'unchecked'
  | 'added_item'
  | 'removed_item'
  | 'submitted'
  | 'reopened'
  | 'deleted'
  | 'question'
  | 'note';

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  title: string;
  detail?: string;
  checklistId?: string;
  timestamp: string;
}
