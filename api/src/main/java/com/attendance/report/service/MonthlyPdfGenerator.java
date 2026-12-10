package com.attendance.report.service;

import com.attendance.report.dto.MonthlyPdfRequest;
import com.attendance.report.dto.MonthlyPdfResult;

/**
 * Generates A4 landscape monthly attendance PDF reports for an organization.
 */
public interface MonthlyPdfGenerator {

    MonthlyPdfResult generate(MonthlyPdfRequest request);
}
