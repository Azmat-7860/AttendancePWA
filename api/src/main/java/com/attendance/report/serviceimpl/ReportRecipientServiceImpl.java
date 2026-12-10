package com.attendance.report.serviceimpl;

import com.attendance.report.dto.ReportRecipientDto;
import com.attendance.report.dto.ReportRecipientItemRequest;
import com.attendance.report.dto.UpdateReportRecipientsRequest;
import com.attendance.report.entity.ReportRecipient;
import com.attendance.report.repository.ReportRecipientRepository;
import com.attendance.report.service.ReportRecipientService;
import com.attendance.tenant.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class ReportRecipientServiceImpl implements ReportRecipientService {

    private static final Logger log = LoggerFactory.getLogger(ReportRecipientServiceImpl.class);

    private final ReportRecipientRepository recipientRepository;

    public ReportRecipientServiceImpl(ReportRecipientRepository recipientRepository) {
        this.recipientRepository = recipientRepository;
    }

    @Override
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('OWNER')")
    public List<ReportRecipientDto> getRecipients() {
        UUID orgId = TenantContext.requireTenantId();
        return recipientRepository.findByOrganizationIdAndDeletedAtIsNullOrderByCreatedAtAsc(orgId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    @Transactional
    @PreAuthorize("hasRole('OWNER')")
    public List<ReportRecipientDto> updateRecipients(UpdateReportRecipientsRequest request) {
        UUID orgId = TenantContext.requireTenantId();
        List<ReportRecipientItemRequest> items = request.recipients() != null ? request.recipients() : List.of();

        Set<String> seenEmails = new HashSet<>();
        List<NormalizedItem> normalized = new ArrayList<>(items.size());
        for (ReportRecipientItemRequest item : items) {
            String email = item.email().trim().toLowerCase(Locale.ROOT);
            if (!seenEmails.add(email)) {
                throw new IllegalArgumentException("Duplicate recipient email in list");
            }
            String name = item.name() != null && !item.name().isBlank() ? item.name().trim() : null;
            boolean active = item.active() == null || item.active();
            normalized.add(new NormalizedItem(email, name, active));
        }

        List<ReportRecipient> existingAll = recipientRepository.findByOrganizationId(orgId);
        Map<String, ReportRecipient> byEmail = new HashMap<>();
        for (ReportRecipient existing : existingAll) {
            byEmail.put(existing.getEmail().trim().toLowerCase(Locale.ROOT), existing);
        }

        Instant now = Instant.now();
        List<ReportRecipient> toSave = new ArrayList<>();

        for (NormalizedItem item : normalized) {
            ReportRecipient entity = byEmail.remove(item.email);
            if (entity == null) {
                entity = new ReportRecipient(item.email, item.name, item.active);
            } else {
                entity.setEmail(item.email);
                entity.setName(item.name);
                entity.setActive(item.active);
                entity.setDeletedAt(null);
            }
            toSave.add(entity);
        }

        // Soft-delete removed recipients
        for (ReportRecipient removed : byEmail.values()) {
            if (removed.getDeletedAt() == null) {
                removed.setDeletedAt(now);
                toSave.add(removed);
            }
        }

        recipientRepository.saveAll(toSave);
        log.info("Updated report recipients orgId={} count={}", orgId, normalized.size());

        return recipientRepository.findByOrganizationIdAndDeletedAtIsNullOrderByCreatedAtAsc(orgId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    private ReportRecipientDto toDto(ReportRecipient entity) {
        return new ReportRecipientDto(
                entity.getId(),
                entity.getEmail(),
                entity.getName(),
                entity.isActive(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private record NormalizedItem(String email, String name, boolean active) {
    }
}
