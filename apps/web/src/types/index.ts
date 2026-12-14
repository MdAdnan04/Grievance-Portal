export type UserRole = 'CITIZEN' | 'FIELD_CREW' | 'DEPT_SUPERVISOR' | 'DEPT_HEAD' | 'CITY_AUDITOR' | 'ADMIN';

export type TicketStatus = 
  | 'SUBMITTED'
  | 'ROUTED'
  | 'TRIAGE_QUEUE'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_FIELD_PROOF'
  | 'PENDING_CITIZEN_VERIFICATION'
  | 'DISPUTED'
  | 'CLOSED'
  | 'CANCELLED';

export type TicketPriority = 'LOW' | 'STANDARD' | 'HIGH' | 'CRITICAL';

export type MediaType = 'IMAGE' | 'VIDEO' | 'AUDIO';

export type VerificationResult = 'PASS' | 'FAIL' | 'INCONCLUSIVE';

export type SlaTier = 'L1' | 'L2' | 'L3';

export type NotificationChannel = 'SMS' | 'WHATSAPP' | 'EMAIL' | 'PUSH' | 'IN_APP';

export interface User {
  id: string;
  username?: string;
  phone: string;
  email?: string;
  name: string;
  dateOfBirth?: string;
  location?: string;
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
  role: UserRole;
  avatarUrl?: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface RegisterInput {
  username: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  location: string;
  state: string;
  district: string;
  city: string;
  pinCode: string;
  captchaId: string;
  captchaAnswer: string;
}

export type CompleteProfileInput = Omit<RegisterInput, 'phone'>;

export interface PriorityKeyword {
  id: string;
  keyword: string;
  priority: TicketPriority;
  isActive: boolean;
  createdAt: string;
}

export interface Department {
  id: string;
  slug: string;
  name: string;
  description?: string;
  contactEmail?: string;
  contactPhone?: string;
  slaConfig: Record<string, number>;
  isActive: boolean;
  categories?: Category[];
  _count?: { tickets: number };
}

export interface Category {
  id: string;
  departmentId: string;
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  slaHours: Record<string, number>;
  requiresFieldProof: boolean;
  isActive: boolean;
  department?: Department;
  slaPolicies?: SlaPolicy[];
}

export interface SlaPolicy {
  id: string;
  categoryId: string;
  priority: TicketPriority;
  responseHours: number;
  resolutionHours: number;
  l1EscalationHours?: number;
  l2EscalationHours?: number;
  l3EscalationHours?: number;
  isActive: boolean;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  canonicalTicketId?: string;
  reportCount: number;
  title: string;
  description?: string;
  location: GeoJSON.Point;
  locationAccuracyMeters?: number;
  locationVerified: boolean;
  address?: string;
  departmentId?: string;
  categoryId?: string;
  severity?: string;
  priority: TicketPriority;
  status: TicketStatus;
  aiClassification?: any;
  aiConfidence?: number;
  embeddings?: number[];
  assignedCrewId?: string;
  assignedSupervisorId?: string;
  slaDueAt?: string;
  slaPausedAt?: string;
  slaBreachLevel?: SlaTier;
  matchedKeyword?: string;
  isRepeated?: boolean;
  closureCode?: string;
  pendingVerificationAt?: string;
  adminOverrideCode?: string | null;
  adminOverrideUnlocked?: boolean;
  overrideUnlockAt?: string | null;
  closedByOverride?: boolean;
  closedAt?: string;
  closedById?: string;
  closedBy?: { id: string; name: string; role?: UserRole };
  cancellationReason?: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  
  department?: Department;
  category?: Category;
  assignedCrew?: User;
  assignedSupervisor?: User;
  createdBy?: User;
  media?: Media[];
  fieldProofs?: FieldProof[];
  verifications?: CitizenVerification[];
  reporters?: TicketReporter[];
  slaBreaches?: SlaBreach[];
  _count?: { reporters: number; verifications: number };
}

export interface TicketReporter {
  id: string;
  ticketId: string;
  userId: string;
  isOriginalReporter: boolean;
  joinedAt: string;
  notificationPreferences: Record<string, boolean>;
  verifiedAt?: string;
  verificationVote?: string;
  user?: User;
}

export interface Media {
  id: string;
  ticketId: string;
  uploadedById: string;
  type: MediaType;
  mimeType: string;
  fileSize: number;
  s3Key: string;
  s3Bucket: string;
  thumbnailS3Key?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  exifData?: any;
  gpsLatitude?: number;
  gpsLongitude?: number;
  gpsAccuracyMeters?: number;
  capturedAt?: string;
  isLiveCapture: boolean;
  isFieldProof: boolean;
  verificationResult?: VerificationResult;
  verificationDetails?: any;
  createdAt: string;
  uploadedBy?: User;
}

export interface FieldProof {
  id: string;
  ticketId: string;
  crewId: string;
  mediaId: string;
  gpsLocation: GeoJSON.Point;
  distanceFromTicketMeters: number;
  withinGeofence: boolean;
  capturedAt: string;
  deviceInfo?: any;
  offlineQueueId?: string;
  syncedAt?: string;
  verificationResult?: VerificationResult;
  verificationDetails?: any;
  verifiedAt?: string;
  verifiedById?: string;
  media?: Media;
  crew?: User;
}

export interface CitizenVerification {
  id: string;
  ticketId: string;
  reporterId: string;
  vote: 'approve' | 'dispute';
  reason?: string;
  disputeMediaId?: string;
  createdAt: string;
  reporter?: User;
  disputeMedia?: Media;
}

export interface SlaBreach {
  id: string;
  ticketId: string;
  tier: SlaTier;
  breachedAt: string;
  notifiedUsers: string[];
  acknowledgedAt?: string;
  acknowledgedById?: string;
  resolvedAt?: string;
  acknowledgedBy?: User;
}

export interface RepeatFailure {
  id: string;
  originalTicketId: string;
  newTicketId: string;
  distanceMeters: number;
  daysBetween: number;
  semanticSimilarity: number;
  vlmSimilarity: number;
  isConfirmed: boolean;
  responsibleCrewId?: string;
  responsibleDepartmentId?: string;
  penaltyPoints: number;
  escalatedToAuditor: boolean;
  createdAt: string;
  confirmedAt?: string;
  originalTicket?: Ticket;
  newTicket?: Ticket;
  responsibleCrew?: User;
  responsibleDepartment?: Department;
}

export interface DepartmentScore {
  id: string;
  departmentId: string;
  periodStart: string;
  periodEnd: string;
  totalTickets: number;
  slaComplianceRate: number;
  avgResponseTimeHours?: number;
  avgResolutionTimeHours?: number;
  repeatFailureCount: number;
  repeatFailurePenalty: number;
  citizenSatisfactionScore?: number;
  overallScore: number;
}

export interface Notification {
  id: string;
  userId: string;
  ticketId?: string;
  type: string;
  title: string;
  body?: string;
  channels: NotificationChannel[];
  payload: Record<string, any>;
  sentAt?: string;
  readAt?: string;
  createdAt: string;
  ticket?: Ticket;
}

export interface AuditLog {
  id: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  oldValues?: any;
  newValues?: any;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
  user?: User;
}

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface CreateTicketInput {
  title: string;
  description?: string;
  location: Coordinates;
  address?: string;
  mediaIds?: string[];
}

export interface UpdateTicketInput {
  title?: string;
  description?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  departmentId?: string;
  categoryId?: string;
  assignedCrewId?: string;
  assignedSupervisorId?: string;
  cancellationReason?: string;
}

export interface CitizenVerificationInput {
  vote: 'approve' | 'dispute';
  closureCode?: string;
  reason?: string;
  disputeMediaId?: string;
}

export interface FieldProofInput {
  ticketId: string;
  mediaId: string;
  location: Coordinates;
  capturedAt: string;
  deviceInfo?: any;
  offlineQueueId?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TicketsPage {
  tickets: Ticket[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NotificationsPage {
  notifications: Notification[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TicketStats {
  totalTickets: number;
  openTickets: number;
  triageQueue: number;
  assignedToMe: number;
  pendingVerification: number;
  slaBreaches: number;
  closedToday: number;
  avgResolutionHours: number;
}

export interface ApiError {
  error: string;
  code: string;
  details?: any;
}

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}