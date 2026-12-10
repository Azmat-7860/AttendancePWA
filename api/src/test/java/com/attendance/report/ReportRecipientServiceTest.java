package com.attendance.report;

import com.attendance.report.dto.ReportRecipientDto;
import com.attendance.report.dto.ReportRecipientItemRequest;
import com.attendance.report.dto.UpdateReportRecipientsRequest;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.entity.ReportRecipient;
import com.attendance.report.repository.ReportRecipientRepository;
import com.attendance.report.serviceimpl.ReportRecipientServiceImpl;
import com.attendance.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ReportRecipientServiceTest {

    private UUID orgA;
    private UUID orgB;
    private final List<ReportRecipient> store = new ArrayList<>();
    private ReportRecipientServiceImpl service;

    @BeforeEach
    void setUp() {
        orgA = UUID.randomUUID();
        orgB = UUID.randomUUID();
        store.clear();

        ReportRecipientRepository repo = (ReportRecipientRepository) Proxy.newProxyInstance(
                ReportRecipientRepository.class.getClassLoader(),
                new Class<?>[]{ReportRecipientRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByOrganizationIdAndDeletedAtIsNullOrderByCreatedAtAsc" -> {
                        UUID orgId = (UUID) args[0];
                        yield store.stream()
                                .filter(r -> orgId.equals(r.getOrganizationId()) && r.getDeletedAt() == null)
                                .toList();
                    }
                    case "findByOrganizationId" -> {
                        UUID orgId = (UUID) args[0];
                        yield store.stream()
                                .filter(r -> orgId.equals(r.getOrganizationId()))
                                .toList();
                    }
                    case "saveAll" -> {
                        @SuppressWarnings("unchecked")
                        Iterable<ReportRecipient> items = (Iterable<ReportRecipient>) args[0];
                        List<ReportRecipient> saved = new ArrayList<>();
                        for (ReportRecipient item : items) {
                            if (item.getId() == null) {
                                item.setId(UUID.randomUUID());
                                item.setOrganizationId(TenantContext.requireTenantId());
                                store.add(item);
                            }
                            saved.add(item);
                        }
                        yield saved;
                    }
                    default -> List.of();
                }
        );

        service = new ReportRecipientServiceImpl(repo);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void updatesNormalizesRestoresAndSoftDeletesWithinTenantOnly() {
        // Seed orgB recipient to verify tenant isolation
        ReportRecipient orgBRec = new ReportRecipient("other@orgb.com", "Other", true);
        orgBRec.setId(UUID.randomUUID());
        orgBRec.setOrganizationId(orgB);
        store.add(orgBRec);

        TenantContext.setTenantId(orgA);

        List<ReportRecipientDto> initial = service.updateRecipients(new UpdateReportRecipientsRequest(List.of(
                new ReportRecipientItemRequest("  Owner@Company.COM ", "Owner", true),
                new ReportRecipientItemRequest("accountant@company.com", "Accountant", false)
        )));

        assertThat(initial).hasSize(2);
        assertThat(initial).extracting(ReportRecipientDto::email)
                .containsExactly("owner@company.com", "accountant@company.com");

        // Remove accountant, keep owner
        List<ReportRecipientDto> updated = service.updateRecipients(new UpdateReportRecipientsRequest(List.of(
                new ReportRecipientItemRequest("owner@company.com", "Owner", true)
        )));
        assertThat(updated).hasSize(1);
        assertThat(store.stream().filter(r -> orgA.equals(r.getOrganizationId()) && r.getDeletedAt() != null))
                .hasSize(1);

        // Re-add accountant -> restores soft-deleted row
        List<ReportRecipientDto> restored = service.updateRecipients(new UpdateReportRecipientsRequest(List.of(
                new ReportRecipientItemRequest("owner@company.com", "Owner", true),
                new ReportRecipientItemRequest("accountant@company.com", "Accountant", true)
        )));
        assertThat(restored).hasSize(2);
        assertThat(store.stream().filter(r -> orgA.equals(r.getOrganizationId()))).hasSize(2);

        // Org B remains untouched
        TenantContext.setTenantId(orgB);
        assertThat(service.getRecipients()).extracting(ReportRecipientDto::email)
                .containsExactly("other@orgb.com");
    }

    @Test
    void rejectsDuplicateEmailsInUpdateRequest() {
        TenantContext.setTenantId(orgA);

        assertThatThrownBy(() -> service.updateRecipients(new UpdateReportRecipientsRequest(List.of(
                new ReportRecipientItemRequest("dup@company.com", "One", true),
                new ReportRecipientItemRequest("DUP@company.com", "Two", true)
        )))).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Duplicate");
    }

    @Test
    void monthlyReportDefaultsArePendingVersionOneZeroAttempts() {
        MonthlyReport report = new MonthlyReport();
        report.setOrganizationId(orgA);
        report.setPeriodMonth("2026-11");
        report.setGeneratedAt(Instant.now());

        assertThat(report.getStatus()).isEqualTo(MonthlyReportStatus.PENDING);
        assertThat(report.getVersion()).isEqualTo(1);
        assertThat(report.getAttempts()).isZero();
    }
}
