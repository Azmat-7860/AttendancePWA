package com.attendance.common.security;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * In-memory Bucket4j token-bucket rate limiter for auth and sync endpoints.
 */
@Service
public class RateLimitService {

    private static final int MAX_BUCKETS = 10_000;

    private final SecurityProperties properties;
    private final Map<String, Bucket> buckets = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Bucket> eldest) {
                    return size() > MAX_BUCKETS;
                }
            }
    );

    public RateLimitService(SecurityProperties properties) {
        this.properties = properties;
    }

    public ConsumptionProbe tryConsumeAuth(String clientKey) {
        Bucket bucket = buckets.computeIfAbsent("auth:" + clientKey, k -> buildBucket(
                Math.max(1L, properties.getAuthRateLimitCapacity()),
                Math.max(1L, properties.getAuthRateLimitRefillMinutes())
        ));
        return bucket.tryConsumeAndReturnRemaining(1);
    }

    public ConsumptionProbe tryConsumeSync(String tenantOrClientKey) {
        Bucket bucket = buckets.computeIfAbsent("sync:" + tenantOrClientKey, k -> buildBucket(
                Math.max(1L, properties.getSyncRateLimitCapacity()),
                Math.max(1L, properties.getSyncRateLimitRefillMinutes())
        ));
        return bucket.tryConsumeAndReturnRemaining(1);
    }

    public void clear() {
        buckets.clear();
    }

    private Bucket buildBucket(long capacity, long refillMinutes) {
        Bandwidth limit = Bandwidth.builder()
                .capacity(capacity)
                .refillGreedy(capacity, Duration.ofMinutes(refillMinutes))
                .build();
        return Bucket.builder().addLimit(limit).build();
    }
}
