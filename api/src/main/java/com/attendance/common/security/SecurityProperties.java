package com.attendance.common.security;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
@ConfigurationProperties(prefix = "app.security")
public class SecurityProperties {

    private List<String> corsAllowedOrigins = new ArrayList<>(List.of("http://localhost:5173"));
    private boolean rateLimitEnabled = true;
    private long authRateLimitCapacity = 20;
    private long authRateLimitRefillMinutes = 1;
    private long syncRateLimitCapacity = 60;
    private long syncRateLimitRefillMinutes = 1;
    private boolean hstsEnabled = false;

    public List<String> getCorsAllowedOrigins() {
        return corsAllowedOrigins;
    }

    public void setCorsAllowedOrigins(List<String> corsAllowedOrigins) {
        this.corsAllowedOrigins = corsAllowedOrigins != null ? corsAllowedOrigins : new ArrayList<>();
    }

    public boolean isRateLimitEnabled() {
        return rateLimitEnabled;
    }

    public void setRateLimitEnabled(boolean rateLimitEnabled) {
        this.rateLimitEnabled = rateLimitEnabled;
    }

    public long getAuthRateLimitCapacity() {
        return authRateLimitCapacity;
    }

    public void setAuthRateLimitCapacity(long authRateLimitCapacity) {
        this.authRateLimitCapacity = authRateLimitCapacity;
    }

    public long getAuthRateLimitRefillMinutes() {
        return authRateLimitRefillMinutes;
    }

    public void setAuthRateLimitRefillMinutes(long authRateLimitRefillMinutes) {
        this.authRateLimitRefillMinutes = authRateLimitRefillMinutes;
    }

    public long getSyncRateLimitCapacity() {
        return syncRateLimitCapacity;
    }

    public void setSyncRateLimitCapacity(long syncRateLimitCapacity) {
        this.syncRateLimitCapacity = syncRateLimitCapacity;
    }

    public long getSyncRateLimitRefillMinutes() {
        return syncRateLimitRefillMinutes;
    }

    public void setSyncRateLimitRefillMinutes(long syncRateLimitRefillMinutes) {
        this.syncRateLimitRefillMinutes = syncRateLimitRefillMinutes;
    }

    public boolean isHstsEnabled() {
        return hstsEnabled;
    }

    public void setHstsEnabled(boolean hstsEnabled) {
        this.hstsEnabled = hstsEnabled;
    }
}
