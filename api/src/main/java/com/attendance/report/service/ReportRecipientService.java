package com.attendance.report.service;

import com.attendance.report.dto.ReportRecipientDto;
import com.attendance.report.dto.UpdateReportRecipientsRequest;

import java.util.List;

public interface ReportRecipientService {

    List<ReportRecipientDto> getRecipients();

    List<ReportRecipientDto> updateRecipients(UpdateReportRecipientsRequest request);
}
