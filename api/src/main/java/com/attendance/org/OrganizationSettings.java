package com.attendance.org;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalTime;
import java.util.UUID;

/**
 * Per-organization settings mapped to {@code organization_settings}.
 */
@Entity
@Table(name = "organization_settings")
public class OrganizationSettings {

    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "organization_id", nullable = false, unique = true)
    private UUID organizationId;

    @Column(name = "standard_hours", nullable = false, precision = 4, scale = 2)
    private BigDecimal standardHours = new BigDecimal("8.00");

    @Column(name = "ot_multiplier", nullable = false, precision = 3, scale = 2)
    private BigDecimal otMultiplier = new BigDecimal("1.50");

    @Column(name = "week_off_day", nullable = false, length = 16)
    private String weekOffDay = "SUNDAY";

    @Column(name = "reminder_time", nullable = false)
    private LocalTime reminderTime = LocalTime.of(18, 0);

    @Column(name = "report_run_time", nullable = false)
    private LocalTime reportRunTime = LocalTime.of(6, 0);

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "server_version", insertable = false, updatable = false)
    private Long serverVersion;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.updatedAt == null) {
            this.updatedAt = now;
        }
        if (this.id == null) {
            this.id = UUID.randomUUID();
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getOrganizationId() {
        return organizationId;
    }

    public void setOrganizationId(UUID organizationId) {
        this.organizationId = organizationId;
    }

    public BigDecimal getStandardHours() {
        return standardHours;
    }

    public void setStandardHours(BigDecimal standardHours) {
        this.standardHours = standardHours;
    }

    public BigDecimal getOtMultiplier() {
        return otMultiplier;
    }

    public void setOtMultiplier(BigDecimal otMultiplier) {
        this.otMultiplier = otMultiplier;
    }

    public String getWeekOffDay() {
        return weekOffDay;
    }

    public void setWeekOffDay(String weekOffDay) {
        this.weekOffDay = weekOffDay;
    }

    public LocalTime getReminderTime() {
        return reminderTime;
    }

    public void setReminderTime(LocalTime reminderTime) {
        this.reminderTime = reminderTime;
    }

    public LocalTime getReportRunTime() {
        return reportRunTime;
    }

    public void setReportRunTime(LocalTime reportRunTime) {
        this.reportRunTime = reportRunTime;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void setDeletedAt(Instant deletedAt) {
        this.deletedAt = deletedAt;
    }

    public Long getServerVersion() {
        return serverVersion;
    }
}
