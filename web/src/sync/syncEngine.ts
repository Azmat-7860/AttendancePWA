import { db, type AttendanceDatabase } from '../db/database';
import { SyncApiClient, syncApiClient } from './syncApi';
import { pushPendingMutations, requeueFailedMutations } from './syncPusher';
import { pullServerChanges } from './syncPuller';
import type { SyncEngineConfig, SyncEngineStatus } from './types';
import { logger } from '../lib/logger';

export class SyncEngine {
  private database: AttendanceDatabase;
  private api: SyncApiClient;
  private config: Required<SyncEngineConfig>;

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pollIntervalTimer: ReturnType<typeof setInterval> | null = null;

  private isRunning = false;
  private isSyncing = false;
  private syncQueuedWhileRunning = false;

  private consecutiveFailures = 0;
  private lastSyncedAt: Date | null = null;
  private lastError: string | null = null;

  private listeners = new Set<(status: SyncEngineStatus) => void>();

  // Bound event handlers for clean removal
  private handleOnline = () => {
    logger.debug('SyncEngine: browser online event detected');
    this.sync();
  };

  private handleFocus = () => {
    logger.debug('SyncEngine: window focus event detected');
    this.sync();
  };

  private handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      logger.debug('SyncEngine: tab visibility restored');
      this.sync();
    }
  };

  constructor(
    database: AttendanceDatabase = db,
    api: SyncApiClient = syncApiClient,
    config: SyncEngineConfig = {}
  ) {
    this.database = database;
    this.api = api;
    this.config = {
      debounceMs: config.debounceMs ?? 2000,
      pollIntervalMs: config.pollIntervalMs ?? 60000,
      maxBatchSize: config.maxBatchSize ?? 50,
      baseBackoffMs: config.baseBackoffMs ?? 2000,
      maxBackoffMs: config.maxBackoffMs ?? 300000, // 5 minutes max
    };
  }

  /**
   * Starts the sync engine: attaches event listeners, recovers orphaned outbox items,
   * starts the 60-second periodic poll ticker, and triggers initial sync.
   */
  async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    logger.debug('Starting SyncEngine...');

    // Recover orphaned 'syncing' items from previous session
    await this.recoverOrphanedOutboxItems();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('focus', this.handleFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    // Schedule 60-second poll ticker
    if (this.config.pollIntervalMs > 0) {
      this.pollIntervalTimer = setInterval(() => {
        logger.debug('SyncEngine: 60-second periodic poll tick');
        this.sync();
      }, this.config.pollIntervalMs);
    }

    // Initial sync
    this.sync();
  }

  /**
   * Stops the sync engine and clears all active timers and event listeners.
   */
  stop(): void {
    this.isRunning = false;

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.pollIntervalTimer) {
      clearInterval(this.pollIntervalTimer);
      this.pollIntervalTimer = null;
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('focus', this.handleFocus);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }

    logger.debug('SyncEngine stopped');
  }

  /**
   * Resets any outbox items that were left in 'syncing' state from a reload or crash back to 'pending'.
   */
  private async recoverOrphanedOutboxItems(): Promise<void> {
    try {
      const orphaned = await this.database.outbox
        .where('status')
        .equals('syncing')
        .toArray();

      if (orphaned.length > 0) {
        logger.debug(`Recovering ${orphaned.length} orphaned outbox items from previous run...`);
        await this.database.transaction('rw', this.database.outbox, async () => {
          for (const item of orphaned) {
            await this.database.outbox.update(item.mutationId, { status: 'pending' });
          }
        });
      }
    } catch (err) {
      logger.error('Failed to recover orphaned outbox items:', err);
    }
  }

  /**
   * Called by local repository save operations when a new outbox entry is appended.
   * Debounces execution by 2 seconds so that changes made within that window are sent together.
   */
  notifyMutation(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    logger.debug(`Mutation queued; debouncing sync in ${this.config.debounceMs}ms`);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.sync();
    }, this.config.debounceMs);

    this.broadcastStatus();
  }

  /**
   * Calculates exponential backoff with random jitter.
   * base * 2^failures + jitter, capped at maxBackoffMs (5 minutes).
   */
  calculateBackoffMs(failures: number): number {
    const exponent = Math.min(Math.max(0, failures - 1), 8);
    const exponential = this.config.baseBackoffMs * Math.pow(2, exponent);
    const jitter = Math.floor(Math.random() * 1000);
    return Math.min(exponential + jitter, this.config.maxBackoffMs);
  }

  /**
   * Executes a sync cycle (push pending mutations, then pull changes).
   */
  async sync(): Promise<void> {
    if (this.isSyncing) {
      this.syncQueuedWhileRunning = true;
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      logger.debug('SyncEngine: skipping sync because device is offline');
      return;
    }

    this.isSyncing = true;
    this.broadcastStatus();

    try {
      // 1. Push pending mutations
      await pushPendingMutations(this.database, this.api, this.config.maxBatchSize);

      // 2. Pull server changes
      await pullServerChanges(this.database, this.api);

      // 3. Reset error count on successful cycle
      this.consecutiveFailures = 0;
      this.lastSyncedAt = new Date();
      this.lastError = null;

      if (this.retryTimer) {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }
    } catch (err) {
      this.consecutiveFailures++;
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.lastError = errorMessage;
      logger.warn(`Sync failed (attempt ${this.consecutiveFailures}): ${errorMessage}`);

      // Schedule retry with exponential backoff & jitter
      const backoffMs = this.calculateBackoffMs(this.consecutiveFailures);
      logger.debug(`Scheduling next sync retry in ${backoffMs}ms`);
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.sync();
      }, backoffMs);
    } finally {
      this.isSyncing = false;
      this.broadcastStatus();

      if (this.syncQueuedWhileRunning) {
        this.syncQueuedWhileRunning = false;
        // Schedule microtask to run queued sync
        Promise.resolve().then(() => this.sync());
      }
    }
  }

  /**
   * Re-queues any previously rejected/failed outbox items back to pending and runs an immediate sync.
   * Triggered by the user tapping Retry or after signing in with a fresh server session.
   */
  async retryFailedAndSync(): Promise<void> {
    const requeued = await requeueFailedMutations(this.database);
    if (requeued > 0) {
      logger.info(`Re-queued ${requeued} failed outbox items for retry`);
    }
    this.consecutiveFailures = 0;
    this.lastError = null;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    await this.broadcastStatus();
    await this.sync();
  }

  async getStatus(): Promise<SyncEngineStatus> {
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();

    const pendingRecords = await this.database.outbox
      .where('status')
      .equals('pending')
      .toArray();

    // Any item that stays Not synced for more than 10 minutes while online becomes Needs attention (TRD 11.7)
    let staleCount = 0;
    let activePendingCount = 0;

    for (const item of pendingRecords) {
      if (isOnline && item.createdAt <= tenMinutesAgo) {
        staleCount++;
      } else {
        activePendingCount++;
      }
    }

    const explicitConflictCount = await this.database.outbox
      .where('status')
      .anyOf(['conflict', 'failed'])
      .count();

    const conflictCount = explicitConflictCount + staleCount;

    return {
      isSyncing: this.isSyncing,
      pendingCount: activePendingCount,
      conflictCount,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
    };
  }

  subscribe(listener: (status: SyncEngineStatus) => void): () => void {
    this.listeners.add(listener);
    this.getStatus().then((status) => listener(status));
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async broadcastStatus(): Promise<void> {
    if (this.listeners.size === 0) return;
    const status = await this.getStatus();
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch (err) {
        logger.error('Error in sync engine status listener:', err);
      }
    }
  }
}

export const syncEngine = new SyncEngine();
