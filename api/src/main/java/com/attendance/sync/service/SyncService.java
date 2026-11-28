package com.attendance.sync.service;

import com.attendance.auth.security.UserPrincipal;
import com.attendance.sync.dto.SyncPullResponse;
import com.attendance.sync.dto.SyncPushRequest;
import com.attendance.sync.dto.SyncPushResponse;

public interface SyncService {

    SyncPushResponse push(SyncPushRequest request, UserPrincipal principal);

    SyncPullResponse pull(long cursor, int limit);
}
