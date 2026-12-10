package com.attendance.report.entity;

import com.attendance.common.entity.BaseTenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/**
 * Email recipient for an organization's monthly attendance report.
 */
@Entity
@Table(name = "report_recipients")
public class ReportRecipient extends BaseTenantEntity {

    @Column(name = "email", nullable = false, length = 255)
    private String email;

    @Column(name = "name", length = 255)
    private String name;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    public ReportRecipient() {
    }

    public ReportRecipient(String email, String name, boolean active) {
        this.email = email;
        this.name = name;
        this.active = active;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }
}
