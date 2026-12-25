package com.attendance.common.security;

import com.attendance.tenant.TenantContext;
import io.github.bucket4j.ConsumptionProbe;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.lang.NonNull;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/**
 * Enforces Bucket4j rate limits on {@code /api/v1/auth/**} and {@code /api/v1/sync/**}.
 * Registered inside the Spring Security filter chain after JWT authentication so sync
 * requests can be keyed by authenticated tenant ID.
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RateLimitFilter.class);

    private final SecurityProperties properties;
    private final RateLimitService rateLimitService;

    public RateLimitFilter(SecurityProperties properties, RateLimitService rateLimitService) {
        this.properties = properties;
        this.rateLimitService = rateLimitService;
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        if (!properties.isRateLimitEnabled()) {
            filterChain.doFilter(request, response);
            return;
        }

        String uri = request.getRequestURI();
        ConsumptionProbe probe = null;
        String bucketScope = null;

        if (uri.startsWith("/api/v1/auth/")) {
            bucketScope = "auth";
            probe = rateLimitService.tryConsumeAuth(clientIp(request));
        } else if (uri.startsWith("/api/v1/sync/")) {
            bucketScope = "sync";
            UUID tenantId = TenantContext.getTenantId();
            String key = tenantId != null ? "org:" + tenantId : "ip:" + clientIp(request);
            probe = rateLimitService.tryConsumeSync(key);
        }

        if (probe != null && !probe.isConsumed()) {
            long retryAfterSeconds = Math.max(1L, TimeUnit.NANOSECONDS.toSeconds(probe.getNanosToWaitForRefill()));
            log.warn("Rate limit exceeded scope={} uri={} orgId={}", bucketScope, uri, TenantContext.getTenantId());
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
            response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfterSeconds));
            response.getWriter().write("""
                    {
                      "type": "about:blank",
                      "title": "Too Many Requests",
                      "status": 429,
                      "detail": "Rate limit exceeded. Please retry later.",
                      "retryAfterSeconds": %d
                    }
                    """.formatted(retryAfterSeconds));
            return;
        }

        filterChain.doFilter(request, response);
    }

    private String clientIp(HttpServletRequest request) {
        String addr = request.getRemoteAddr();
        return (addr != null && !addr.isBlank()) ? addr : "unknown";
    }
}
