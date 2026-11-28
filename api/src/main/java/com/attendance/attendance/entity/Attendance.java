package com.attendance.attendance.entity;

import com.attendance.common.entity.BaseTenantEntity;
import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Attendance entity recording a worker's daily attendance at a site.
 */
@Entity
@Table(name = "attendance")
public class Attendance extends BaseTenantEntity {

    @Column(name = "worker_id", nullable = false)
    private UUID workerId;

    @Column(name = "site_id", nullable = false)
    private UUID siteId;

    @Column(name = "work_date", nullable = false)
    private LocalDate workDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    private AttendanceStatus status;

    @Column(name = "in_time")
    private Instant inTime;

    @Column(name = "out_time")
    private Instant outTime;

    @Column(name = "ot_minutes", nullable = false)
    private int otMinutes = 0;

    @Column(name = "note")
    private String note;

    @Column(name = "marked_by")
    private UUID markedBy;

    public Attendance() {
    }

    public UUID getWorkerId() {
        return workerId;
    }

    public void setWorkerId(UUID workerId) {
        this.workerId = workerId;
    }

    public UUID getSiteId() {
        return siteId;
    }

    public void setSiteId(UUID siteId) {
        this.siteId = siteId;
    }

    public LocalDate getWorkDate() {
        return workDate;
    }

    public void setWorkDate(LocalDate workDate) {
        this.workDate = workDate;
    }

    public AttendanceStatus getStatus() {
        return status;
    }

    public void setStatus(AttendanceStatus status) {
        this.status = status;
    }

    public Instant getInTime() {
        return inTime;
    }

    public void setInTime(Instant inTime) {
        this.inTime = inTime;
    }

    public Instant getOutTime() {
        return outTime;
    }

    public void setOutTime(Instant outTime) {
        this.outTime = outTime;
    }

    public int getOtMinutes() {
        return otMinutes;
    }

    public void setOtMinutes(int otMinutes) {
        this.otMinutes = otMinutes;
    }

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note;
    }

    public UUID getMarkedBy() {
        return markedBy;
    }

    public void setMarkedBy(UUID markedBy) {
        this.markedBy = markedBy;
    }
}
