package com.attendance.report.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "app.report")
public class ReportProperties {

    private String cronSecret = "";
    private boolean schedulerEnabled = true;

    public String getCronSecret() {
        return cronSecret;
    }

    public void setCronSecret(String cronSecret) {
        this.cronSecret = cronSecret;
    }

    public boolean isSchedulerEnabled() {
        return schedulerEnabled;
    }

    public void setSchedulerEnabled(boolean schedulerEnabled) {
        this.schedulerEnabled = schedulerEnabled;
    }
}
