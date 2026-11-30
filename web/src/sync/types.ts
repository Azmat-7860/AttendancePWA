import type { OutboxOp, SyncEntityType } from '../db/types';

export type SyncMutationStatus = 'applied' | 'conflict' | 'rejected';

export interface SyncMutationRequestDto {
  mutationId: string;
  entity: SyncEntityType;
  entityId: string;
  op: OutboxOp;
  baseVersion: number | null;
  payload: Record<string, unknown>;
  clientTime: string;
}

export interface SyncPushRequestDto {
  mutations: SyncMutationRequestDto[];
}

export interface SyncRecordDto {
  entity: SyncEntityType;
  id: string;
  organizationId: string;
  serverVersion: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  data: Record<string, unknown>;
}

export interface SyncMutationResultDto {
  mutationId: string;
  entity: SyncEntityType;
  entityId: string;
  status: SyncMutationStatus;
  reason?: string | null;
  serverRecord?: SyncRecordDto | null;
}

export interface SyncPushResponseDto {
  results: SyncMutationResultDto[];
}

export interface SyncPullResponseDto {
  changes: SyncRecordDto[];
  nextCursor: number;
  hasMore: boolean;
}

export interface SyncEngineStatus {
  isSyncing: boolean;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: Date | null;
  lastError: string | null;
}

export interface SyncEngineConfig {
  debounceMs?: number;
  pollIntervalMs?: number;
  maxBatchSize?: number;
  maxBackoffMs?: number;
  baseBackoffMs?: number;
}
