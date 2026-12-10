package com.attendance.report.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record UpdateReportRecipientsRequest(
        @NotNull(message = "recipients list is required")
        @Size(max = 50, message = "At most 50 report recipients are allowed")
        List<@Valid ReportRecipientItemRequest> recipients
) {
}
