package com.attendance.report.controller;

import com.attendance.report.dto.ReportRecipientDto;
import com.attendance.report.dto.UpdateReportRecipientsRequest;
import com.attendance.report.service.ReportRecipientService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/settings")
public class ReportSettingsController {

    private final ReportRecipientService reportRecipientService;

    public ReportSettingsController(ReportRecipientService reportRecipientService) {
        this.reportRecipientService = reportRecipientService;
    }

    @GetMapping("/report-recipients")
    public ResponseEntity<List<ReportRecipientDto>> getReportRecipients() {
        return ResponseEntity.ok(reportRecipientService.getRecipients());
    }

    @PutMapping("/report-recipients")
    public ResponseEntity<List<ReportRecipientDto>> updateReportRecipients(
            @Valid @RequestBody UpdateReportRecipientsRequest request
    ) {
        return ResponseEntity.ok(reportRecipientService.updateRecipients(request));
    }
}
