export type SyncStatus = 'synced' | 'syncing' | 'pending' | 'conflict';

export type SyncEntityType = 'worker' | 'site' | 'attendance' | 'advance' | 'payment' | 'worker_site';

export type OutboxOp = 'upsert' | 'delete';

export type OutboxStatus = 'pending' | 'syncing' | 'failed' | 'conflict';

export type PayType = 'DAILY' | 'HOURLY' | 'MONTHLY';

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE';

export interface SyncableRecord {
  id: string;
  updatedAt: string;
  syncStatus: SyncStatus;
  serverVersion: number;
  deletedAt: string | null;
}

export interface SiteRecord extends SyncableRecord {
  name: string;
  location: string;
  active: boolean;
}

export interface WorkerRecord extends SyncableRecord {
  name: string;
  phone: string;
  skill: string;
  payType: PayType;
  rate: string;
  active: boolean;
  siteId?: string | null;
}

export interface AttendanceRecord extends SyncableRecord {
  workerId: string;
  siteId: string;
  workDate: string;
  status: AttendanceStatus;
  otHours: number;
  note: string | null;
}

export interface AdvanceRecord extends SyncableRecord {
  workerId: string;
  amount: string;
  advanceDate: string;
  note: string | null;
  recoveredAmount: string;
  reversesId: string | null;
}

export interface PaymentRecord extends SyncableRecord {
  workerId: string;
  periodStart: string;
  periodEnd: string;
  gross: string;
  deductions: string;
  net: string;
  paidAmount: string;
  paidOn: string;
  mode: string;
}

export interface OutboxRecord {
  mutationId: string;
  entity: SyncEntityType;
  entityId: string;
  op: OutboxOp;
  baseVersion: number;
  payload: Record<string, unknown>;
  serverPayload?: Record<string, unknown> | null;
  serverVersion?: number | null;
  clientTime: string;
  status: OutboxStatus;
  retryCount: number;
  nextRetryAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface SyncMetaRecord {
  key: string;
  value: string;
  updatedAt: string;
}
