package com.attendance.report.serviceimpl;

import com.attendance.advance.entity.Advance;
import com.attendance.advance.repository.AdvanceRepository;
import com.attendance.attendance.entity.Attendance;
import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.attendance.repository.AttendanceRepository;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.org.OrganizationSettings;
import com.attendance.org.OrganizationSettingsRepository;
import com.attendance.payroll.dto.PayrollInput;
import com.attendance.payroll.dto.PayrollResult;
import com.attendance.payroll.service.PayrollCalculationService;
import com.attendance.report.dto.MonthlyPdfRequest;
import com.attendance.report.dto.MonthlyPdfResult;
import com.attendance.report.service.MonthlyPdfGenerator;
import com.attendance.site.entity.Site;
import com.attendance.site.repository.SiteRepository;
import com.attendance.worker.entity.PayType;
import com.attendance.worker.entity.Worker;
import com.attendance.worker.entity.WorkerSite;
import com.attendance.worker.repository.WorkerRepository;
import com.attendance.worker.repository.WorkerSiteRepository;
import com.openhtmltopdf.outputdevice.helper.BaseRendererBuilder;
import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.MessageDigest;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class MonthlyPdfGeneratorImpl implements MonthlyPdfGenerator {

    private static final Logger log = LoggerFactory.getLogger(MonthlyPdfGeneratorImpl.class);

    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter TS_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm z", Locale.ENGLISH);

    private static final String FONT_LATIN = "/fonts/NotoSans-Regular.ttf";
    private static final String FONT_DEVANAGARI = "/fonts/NotoSansDevanagari-Regular.ttf";
    private static final String FONT_ORIYA = "/fonts/NotoSansOriya-Regular.ttf";

    private final OrganizationRepository organizationRepository;
    private final OrganizationSettingsRepository organizationSettingsRepository;
    private final SiteRepository siteRepository;
    private final WorkerRepository workerRepository;
    private final WorkerSiteRepository workerSiteRepository;
    private final AttendanceRepository attendanceRepository;
    private final AdvanceRepository advanceRepository;
    private final PayrollCalculationService payrollCalculationService;

    public MonthlyPdfGeneratorImpl(
            OrganizationRepository organizationRepository,
            OrganizationSettingsRepository organizationSettingsRepository,
            SiteRepository siteRepository,
            WorkerRepository workerRepository,
            WorkerSiteRepository workerSiteRepository,
            AttendanceRepository attendanceRepository,
            AdvanceRepository advanceRepository,
            PayrollCalculationService payrollCalculationService
    ) {
        this.organizationRepository = organizationRepository;
        this.organizationSettingsRepository = organizationSettingsRepository;
        this.siteRepository = siteRepository;
        this.workerRepository = workerRepository;
        this.workerSiteRepository = workerSiteRepository;
        this.attendanceRepository = attendanceRepository;
        this.advanceRepository = advanceRepository;
        this.payrollCalculationService = payrollCalculationService;
    }

    @Override
    @Transactional(readOnly = true)
    public MonthlyPdfResult generate(MonthlyPdfRequest request) {
        UUID orgId = request.organizationId();
        YearMonth period = request.periodMonth();
        LocalDate from = period.atDay(1);
        LocalDate to = period.atEndOfMonth();

        Organization org = organizationRepository.findById(orgId)
                .filter(o -> o.getDeletedAt() == null)
                .orElseThrow(() -> new IllegalArgumentException("Organization not found: " + orgId));

        OrganizationSettings settings = organizationSettingsRepository
                .findByOrganizationIdAndDeletedAtIsNull(orgId)
                .orElse(null);

        ZoneId zoneId = resolveZone(org.getTimezone());
        DayOfWeek weekOffDay = resolveWeekOffDay(settings != null ? settings.getWeekOffDay() : "SUNDAY");
        int standardHours = settings != null ? settings.getStandardHours().intValue() : PayrollInput.DEFAULT_STANDARD_HOURS;
        BigDecimal otMultiplier = settings != null ? settings.getOtMultiplier() : PayrollInput.DEFAULT_OT_MULTIPLIER;

        String generatedAtStr = TS_FMT.format(ZonedDateTime.now(zoneId));
        String dataAsOfStr = TS_FMT.format(request.dataAsOf().atZone(zoneId));
        String monthLabel = MONTH_FMT.format(period);

        List<Site> sites = siteRepository.findByOrganizationId(orgId).stream()
                .filter(s -> s.getDeletedAt() == null)
                .sorted(Comparator.comparing(Site::getName, String.CASE_INSENSITIVE_ORDER))
                .toList();

        Map<UUID, Worker> workerMap = new HashMap<>();
        for (Worker w : workerRepository.findByOrganizationId(orgId)) {
            if (w.getDeletedAt() == null) {
                workerMap.put(w.getId(), w);
            }
        }

        StringBuilder html = new StringBuilder(16384);
        appendDocumentStart(html, org.getName(), monthLabel, request.version());

        int orgPresent = 0;
        int orgHalf = 0;
        int orgAbsent = 0;
        int orgLeave = 0;
        int orgOtMinutes = 0;
        BigDecimal orgPayableDays = BigDecimal.ZERO;
        Set<UUID> orgWorkerIds = new HashSet<>();
        int renderedSites = 0;

        // Track per-worker totals across sites for optional wage summary
        Map<UUID, WorkerAggregate> wageAggregates = request.includeWageSummary() ? new LinkedHashMap<>() : null;

        for (Site site : sites) {
            List<Attendance> siteAttendance = attendanceRepository
                    .findByOrganizationIdAndSiteIdAndWorkDateBetweenAndDeletedAtIsNull(orgId, site.getId(), from, to);

            if (!site.isActive() && siteAttendance.isEmpty()) {
                continue;
            }

            List<Worker> siteWorkers = resolveSiteWorkers(orgId, site.getId(), from, to, siteAttendance, workerMap);
            if (siteWorkers.isEmpty() && siteAttendance.isEmpty()) {
                continue;
            }

            Map<UUID, Map<Integer, Attendance>> attByWorkerDay = indexAttendanceByWorkerAndDay(siteAttendance);

            if (renderedSites > 0) {
                html.append("<div class=\"page-break\"></div>");
            }
            renderedSites++;

            appendSiteHeader(html, org.getName(), monthLabel, site.getName(), generatedAtStr, dataAsOfStr);
            appendSiteGridHeader(html, period, weekOffDay);

            int sitePresent = 0;
            int siteHalf = 0;
            int siteAbsent = 0;
            int siteLeave = 0;
            int siteOtMinutes = 0;
            BigDecimal sitePayableDays = BigDecimal.ZERO;

            int rowNum = 0;
            for (Worker worker : siteWorkers) {
                rowNum++;
                orgWorkerIds.add(worker.getId());
                Map<Integer, Attendance> dayMap = attByWorkerDay.getOrDefault(worker.getId(), Map.of());

                int wPresent = 0;
                int wHalf = 0;
                int wAbsent = 0;
                int wLeave = 0;
                int wOtMinutes = 0;

                String rowClass = (rowNum % 2 == 0) ? " class=\"alt\"" : "";
                html.append("<tr").append(rowClass).append(">");
                html.append("<td class=\"num\">").append(rowNum).append("</td>");
                html.append("<td class=\"name\">").append(escapeHtml(worker.getName())).append("</td>");

                int daysInMonth = period.lengthOfMonth();
                for (int day = 1; day <= daysInMonth; day++) {
                    LocalDate date = period.atDay(day);
                    boolean isWeekOff = date.getDayOfWeek() == weekOffDay;
                    Attendance att = dayMap.get(day);
                    String code = "-";
                    String cellClass = isWeekOff ? "day week-off" : "day";

                    if (att != null) {
                        switch (att.getStatus()) {
                            case PRESENT -> {
                                code = "P";
                                wPresent++;
                                cellClass += " st-p";
                            }
                            case HALF_DAY -> {
                                code = "H";
                                wHalf++;
                                cellClass += " st-h";
                            }
                            case ABSENT -> {
                                code = "A";
                                wAbsent++;
                                cellClass += " st-a";
                            }
                            case LEAVE -> {
                                code = "L";
                                wLeave++;
                                cellClass += " st-l";
                            }
                        }
                        wOtMinutes += Math.max(0, att.getOtMinutes());
                    }
                    html.append("<td class=\"").append(cellClass).append("\">").append(code).append("</td>");
                }

                BigDecimal wPayable = BigDecimal.valueOf(wPresent)
                        .add(BigDecimal.valueOf(wHalf).multiply(new BigDecimal("0.5")))
                        .setScale(1, RoundingMode.HALF_UP);
                BigDecimal wOtHours = minutesToHours(wOtMinutes);

                html.append("<td class=\"tot\">").append(wPresent).append("</td>");
                html.append("<td class=\"tot\">").append(wHalf).append("</td>");
                html.append("<td class=\"tot\">").append(wAbsent).append("</td>");
                html.append("<td class=\"tot\">").append(wLeave).append("</td>");
                html.append("<td class=\"tot\">").append(formatDecimal(wOtHours)).append("</td>");
                html.append("<td class=\"tot strong\">").append(wPayable.stripTrailingZeros().toPlainString()).append("</td>");
                html.append("</tr>");

                sitePresent += wPresent;
                siteHalf += wHalf;
                siteAbsent += wAbsent;
                siteLeave += wLeave;
                siteOtMinutes += wOtMinutes;
                sitePayableDays = sitePayableDays.add(wPayable);

                if (wageAggregates != null) {
                    wageAggregates.computeIfAbsent(worker.getId(), id -> new WorkerAggregate(worker))
                            .add(wPresent, wHalf, wAbsent, wLeave, wOtMinutes);
                }
            }

            appendSiteTotalsRow(html, period.lengthOfMonth(), sitePresent, siteHalf, siteAbsent, siteLeave, siteOtMinutes, sitePayableDays);
            html.append("</tbody></table>");

            orgPresent += sitePresent;
            orgHalf += siteHalf;
            orgAbsent += siteAbsent;
            orgLeave += siteLeave;
            orgOtMinutes += siteOtMinutes;
            orgPayableDays = orgPayableDays.add(sitePayableDays);
        }

        if (renderedSites == 0) {
            appendSiteHeader(html, org.getName(), monthLabel, "All Sites", generatedAtStr, dataAsOfStr);
            html.append("<p class=\"empty\">No active sites or attendance records for this period.</p>");
        }

        appendOrganizationTotals(html, orgWorkerIds.size(), renderedSites, orgPresent, orgHalf, orgAbsent, orgLeave, orgOtMinutes, orgPayableDays);

        if (request.includeWageSummary() && wageAggregates != null && !wageAggregates.isEmpty()) {
            appendWageSummarySection(html, orgId, org.getName(), monthLabel, from, to, period.lengthOfMonth(),
                    standardHours, otMultiplier, generatedAtStr, dataAsOfStr, wageAggregates);
        }

        html.append("</body></html>");

        byte[] pdfBytes = renderPdf(html.toString());
        String checksum = sha256Hex(pdfBytes);
        BigDecimal totalOtHours = minutesToHours(orgOtMinutes);

        log.info("Generated monthly PDF orgId={} period={} version={} sites={} workers={} bytes={}",
                orgId, period, request.version(), renderedSites, orgWorkerIds.size(), pdfBytes.length);

        return new MonthlyPdfResult(
                pdfBytes,
                checksum,
                orgWorkerIds.size(),
                orgPresent,
                totalOtHours,
                renderedSites
        );
    }

    private List<Worker> resolveSiteWorkers(
            UUID orgId,
            UUID siteId,
            LocalDate from,
            LocalDate to,
            List<Attendance> siteAttendance,
            Map<UUID, Worker> workerMap
    ) {
        Set<UUID> workerIds = new LinkedHashSet<>();
        for (WorkerSite ws : workerSiteRepository.findByOrganizationIdAndSiteId(orgId, siteId)) {
            if (ws.getDeletedAt() != null) continue;
            boolean overlaps = !ws.getFromDate().isAfter(to)
                    && (ws.getToDate() == null || !ws.getToDate().isBefore(from));
            if (overlaps) {
                workerIds.add(ws.getWorkerId());
            }
        }
        for (Attendance att : siteAttendance) {
            workerIds.add(att.getWorkerId());
        }

        List<Worker> result = new ArrayList<>();
        for (UUID wId : workerIds) {
            Worker w = workerMap.get(wId);
            if (w != null && (w.isActive() || siteAttendance.stream().anyMatch(a -> a.getWorkerId().equals(wId)))) {
                result.add(w);
            }
        }
        result.sort(Comparator.comparing(Worker::getName, String.CASE_INSENSITIVE_ORDER));
        return result;
    }

    private Map<UUID, Map<Integer, Attendance>> indexAttendanceByWorkerAndDay(List<Attendance> records) {
        Map<UUID, Map<Integer, Attendance>> map = new HashMap<>();
        for (Attendance att : records) {
            map.computeIfAbsent(att.getWorkerId(), k -> new HashMap<>())
                    .put(att.getWorkDate().getDayOfMonth(), att);
        }
        return map;
    }

    private void appendWageSummarySection(
            StringBuilder html,
            UUID orgId,
            String orgName,
            String monthLabel,
            LocalDate from,
            LocalDate to,
            int calendarDays,
            int standardHours,
            BigDecimal otMultiplier,
            String generatedAtStr,
            String dataAsOfStr,
            Map<UUID, WorkerAggregate> aggregates
    ) {
        Map<UUID, BigDecimal> advancedInPeriod = new HashMap<>();
        Map<UUID, BigDecimal> recoveredInPeriod = new HashMap<>();
        for (Advance adv : advanceRepository.findByOrganizationId(orgId)) {
            if (adv.getDeletedAt() != null) continue;
            if (adv.getAdvanceDate().isBefore(from) || adv.getAdvanceDate().isAfter(to)) continue;
            BigDecimal amt = adv.getAmount() != null ? adv.getAmount() : BigDecimal.ZERO;
            BigDecimal rec = adv.getRecoveredAmount() != null ? adv.getRecoveredAmount() : BigDecimal.ZERO;
            advancedInPeriod.merge(adv.getWorkerId(), amt, BigDecimal::add);
            recoveredInPeriod.merge(adv.getWorkerId(), rec, BigDecimal::add);
        }

        html.append("<div class=\"page-break\"></div>");
        appendSiteHeader(html, orgName, monthLabel, "Wage Summary (Optional)", generatedAtStr, dataAsOfStr);
        html.append("<table class=\"wage-table\"><thead><tr>")
                .append("<th class=\"num\">#</th>")
                .append("<th class=\"name\">Worker Name</th>")
                .append("<th>Pay Type</th>")
                .append("<th class=\"tot\">Present</th>")
                .append("<th class=\"tot\">Half</th>")
                .append("<th class=\"tot\">OT (h)</th>")
                .append("<th class=\"money\">Gross</th>")
                .append("<th class=\"money\">Adv. Recov.</th>")
                .append("<th class=\"money\">Net Pay</th>")
                .append("</tr></thead><tbody>");

        BigDecimal totalGross = BigDecimal.ZERO;
        BigDecimal totalRecovered = BigDecimal.ZERO;
        BigDecimal totalNet = BigDecimal.ZERO;
        int idx = 0;

        for (WorkerAggregate agg : aggregates.values()) {
            idx++;
            Worker w = agg.worker;
            BigDecimal periodAdv = advancedInPeriod.getOrDefault(w.getId(), BigDecimal.ZERO);
            BigDecimal periodRec = recoveredInPeriod.getOrDefault(w.getId(), BigDecimal.ZERO);
            BigDecimal rawDeducted = periodAdv.compareTo(BigDecimal.ZERO) > 0
                    ? periodAdv.subtract(periodRec).max(BigDecimal.ZERO)
                    : periodRec;
            BigDecimal advancesRecovered = rawDeducted.setScale(2, RoundingMode.HALF_UP);
            BigDecimal otHours = minutesToHours(agg.otMinutes);

            PayrollInput input = new PayrollInput(
                    w.getPayType(),
                    w.getRate(),
                    standardHours,
                    otMultiplier,
                    agg.present,
                    agg.half,
                    agg.absent,
                    agg.leave,
                    null,
                    null,
                    otHours,
                    advancesRecovered,
                    w.getPayType() == PayType.MONTHLY ? calendarDays : null
            );
            PayrollResult calc = payrollCalculationService.calculate(input);

            totalGross = totalGross.add(calc.gross());
            totalRecovered = totalRecovered.add(calc.advancesRecovered());
            totalNet = totalNet.add(calc.net());

            String rowClass = (idx % 2 == 0) ? " class=\"alt\"" : "";
            html.append("<tr").append(rowClass).append(">")
                    .append("<td class=\"num\">").append(idx).append("</td>")
                    .append("<td class=\"name\">").append(escapeHtml(w.getName())).append("</td>")
                    .append("<td class=\"day\">").append(w.getPayType().name()).append("</td>")
                    .append("<td class=\"tot\">").append(agg.present).append("</td>")
                    .append("<td class=\"tot\">").append(agg.half).append("</td>")
                    .append("<td class=\"tot\">").append(formatDecimal(otHours)).append("</td>")
                    .append("<td class=\"money\">").append(calc.gross().toPlainString()).append("</td>")
                    .append("<td class=\"money\">").append(calc.advancesRecovered().toPlainString()).append("</td>")
                    .append("<td class=\"money strong\">").append(calc.net().toPlainString()).append("</td>")
                    .append("</tr>");
        }

        html.append("<tr class=\"totals-row\">")
                .append("<td colspan=\"6\" class=\"name\">Organization Wage Totals</td>")
                .append("<td class=\"money\">").append(totalGross.setScale(2, RoundingMode.HALF_UP).toPlainString()).append("</td>")
                .append("<td class=\"money\">").append(totalRecovered.setScale(2, RoundingMode.HALF_UP).toPlainString()).append("</td>")
                .append("<td class=\"money strong\">").append(totalNet.setScale(2, RoundingMode.HALF_UP).toPlainString()).append("</td>")
                .append("</tr></tbody></table>");
    }

    private void appendDocumentStart(StringBuilder html, String orgName, String monthLabel, int version) {
        String footerText = escapeCssString("Report v" + version + " | Changes made after generation are not reflected.");
        html.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>")
                .append("<html xmlns=\"http://www.w3.org/1999/xhtml\"><head>")
                .append("<meta http-equiv=\"Content-Type\" content=\"text/html; charset=UTF-8\"/>")
                .append("<title>").append(escapeHtml(orgName)).append(" - ").append(escapeHtml(monthLabel)).append("</title>")
                .append("<style type=\"text/css\">")
                .append("@page { size: A4 landscape; margin: 10mm 7mm 13mm 7mm;")
                .append("  @bottom-left { content: \"").append(footerText).append("\"; font-family: \"Noto Sans\", \"Noto Sans Devanagari\", \"Noto Sans Oriya\", sans-serif; font-size: 7pt; color: #64748b; }")
                .append("  @bottom-right { content: \"Page \" counter(page) \" of \" counter(pages); font-family: \"Noto Sans\", \"Noto Sans Devanagari\", \"Noto Sans Oriya\", sans-serif; font-size: 7pt; color: #334155; font-weight: bold; }")
                .append("}")
                .append("body { font-family: \"Noto Sans\", \"Noto Sans Devanagari\", \"Noto Sans Oriya\", sans-serif; font-size: 7.5pt; color: #0f172a; margin: 0; }")
                .append(".page-break { page-break-before: always; }")
                .append(".report-header { border-bottom: 1.5px solid #1e293b; padding-bottom: 4px; margin-bottom: 6px; }")
                .append(".report-title { font-size: 12pt; font-weight: bold; color: #0f172a; }")
                .append(".report-meta { font-size: 7.5pt; color: #475569; margin-top: 2px; }")
                .append("table { width: 100%; border-collapse: collapse; table-layout: fixed; }")
                .append("thead { display: table-header-group; }")
                .append("tr { page-break-inside: avoid; }")
                .append("th, td { border: 0.5px solid #cbd5e1; padding: 2px 1px; text-align: center; overflow: hidden; }")
                .append("th { background-color: #1e293b; color: #ffffff; font-size: 6.8pt; font-weight: bold; }")
                .append("th.week-off { background-color: #475569; }")
                .append("td.week-off { background-color: #f1f5f9; }")
                .append("tr.alt td { background-color: #f8fafc; }")
                .append("tr.alt td.week-off { background-color: #e2e8f0; }")
                .append("th.num, td.num { width: 16px; }")
                .append("th.name, td.name { width: 92px; text-align: left; padding-left: 3px; white-space: nowrap; }")
                .append("th.day, td.day { width: 14px; font-size: 6.5pt; }")
                .append("th.tot, td.tot { width: 22px; font-size: 7pt; }")
                .append("th.money, td.money { width: 58px; text-align: right; padding-right: 4px; }")
                .append("td.strong { font-weight: bold; }")
                .append("td.st-p { color: #166534; font-weight: bold; }")
                .append("td.st-h { color: #92400e; font-weight: bold; }")
                .append("td.st-a { color: #991b1b; font-weight: bold; }")
                .append("td.st-l { color: #1d4ed8; font-weight: bold; }")
                .append("tr.totals-row td { background-color: #e2e8f0; font-weight: bold; border-top: 1.5px solid #334155; }")
                .append(".org-summary { margin-top: 10px; padding: 6px 8px; border: 1px solid #94a3b8; background-color: #f8fafc; font-size: 8pt; }")
                .append(".empty { color: #64748b; font-style: italic; margin: 12px 0; }")
                .append("</style></head><body>");
    }

    private void appendSiteHeader(
            StringBuilder html,
            String orgName,
            String monthLabel,
            String siteName,
            String generatedAtStr,
            String dataAsOfStr
    ) {
        html.append("<div class=\"report-header\">")
                .append("<div class=\"report-title\">")
                .append(escapeHtml(orgName))
                .append(" &#8212; Monthly Attendance Report (")
                .append(escapeHtml(monthLabel))
                .append(") &#8212; Site: ")
                .append(escapeHtml(siteName))
                .append("</div>")
                .append("<div class=\"report-meta\">Generated: ")
                .append(escapeHtml(generatedAtStr))
                .append(" | Data as of: ")
                .append(escapeHtml(dataAsOfStr))
                .append(" | Legend: P=Present, H=Half-day, A=Absent, L=Leave (shaded = weekly off)")
                .append("</div></div>");
    }

    private void appendSiteGridHeader(StringBuilder html, YearMonth period, DayOfWeek weekOffDay) {
        html.append("<table><thead><tr>")
                .append("<th class=\"num\">#</th>")
                .append("<th class=\"name\">Worker</th>");
        int days = period.lengthOfMonth();
        for (int d = 1; d <= days; d++) {
            boolean isWeekOff = period.atDay(d).getDayOfWeek() == weekOffDay;
            String cls = isWeekOff ? "day week-off" : "day";
            html.append("<th class=\"").append(cls).append("\">").append(d).append("</th>");
        }
        html.append("<th class=\"tot\">P</th>")
                .append("<th class=\"tot\">H</th>")
                .append("<th class=\"tot\">A</th>")
                .append("<th class=\"tot\">L</th>")
                .append("<th class=\"tot\">OT</th>")
                .append("<th class=\"tot\">Pay</th>")
                .append("</tr></thead><tbody>");
    }

    private void appendSiteTotalsRow(
            StringBuilder html,
            int daysInMonth,
            int present,
            int half,
            int absent,
            int leave,
            int otMinutes,
            BigDecimal payableDays
    ) {
        html.append("<tr class=\"totals-row\">")
                .append("<td colspan=\"").append(2 + daysInMonth).append("\" class=\"name\">Site Totals</td>")
                .append("<td class=\"tot\">").append(present).append("</td>")
                .append("<td class=\"tot\">").append(half).append("</td>")
                .append("<td class=\"tot\">").append(absent).append("</td>")
                .append("<td class=\"tot\">").append(leave).append("</td>")
                .append("<td class=\"tot\">").append(formatDecimal(minutesToHours(otMinutes))).append("</td>")
                .append("<td class=\"tot strong\">").append(payableDays.stripTrailingZeros().toPlainString()).append("</td>")
                .append("</tr>");
    }

    private void appendOrganizationTotals(
            StringBuilder html,
            int totalWorkers,
            int totalSites,
            int present,
            int half,
            int absent,
            int leave,
            int otMinutes,
            BigDecimal payableDays
    ) {
        html.append("<div class=\"org-summary\">")
                .append("<strong>Organization Totals:</strong> ")
                .append("Sites: ").append(totalSites)
                .append(" | Workers: ").append(totalWorkers)
                .append(" | Present: ").append(present)
                .append(" | Half-day: ").append(half)
                .append(" | Absent: ").append(absent)
                .append(" | Leave: ").append(leave)
                .append(" | Overtime: ").append(formatDecimal(minutesToHours(otMinutes))).append(" h")
                .append(" | Payable Days: ").append(payableDays.stripTrailingZeros().toPlainString())
                .append("</div>");
    }

    private byte[] renderPdf(String xhtml) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfRendererBuilder builder = new PdfRendererBuilder();
            builder.useFastMode();
            registerFont(builder, FONT_LATIN, "Noto Sans");
            registerFont(builder, FONT_DEVANAGARI, "Noto Sans Devanagari");
            registerFont(builder, FONT_ORIYA, "Noto Sans Oriya");
            builder.withHtmlContent(xhtml, null);
            builder.toStream(out);
            builder.run();
            return out.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to generate monthly PDF report", ex);
        }
    }

    private void registerFont(PdfRendererBuilder builder, String resourcePath, String family) {
        builder.useFont(() -> {
            InputStream is = MonthlyPdfGeneratorImpl.class.getResourceAsStream(resourcePath);
            if (is == null) {
                throw new IllegalStateException("Missing bundled font resource: " + resourcePath);
            }
            return is;
        }, family, 400, BaseRendererBuilder.FontStyle.NORMAL, true);
    }

    private ZoneId resolveZone(String tz) {
        try {
            return ZoneId.of(tz != null && !tz.isBlank() ? tz : "Asia/Kolkata");
        } catch (Exception ex) {
            return ZoneId.of("Asia/Kolkata");
        }
    }

    private DayOfWeek resolveWeekOffDay(String day) {
        try {
            return DayOfWeek.valueOf(day != null ? day.trim().toUpperCase(Locale.ENGLISH) : "SUNDAY");
        } catch (Exception ex) {
            return DayOfWeek.SUNDAY;
        }
    }

    private BigDecimal minutesToHours(int minutes) {
        return BigDecimal.valueOf(Math.max(0, minutes))
                .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
    }

    private String formatDecimal(BigDecimal value) {
        BigDecimal stripped = value.stripTrailingZeros();
        return stripped.scale() < 0 ? stripped.setScale(0, RoundingMode.UNNECESSARY).toPlainString() : stripped.toPlainString();
    }

    private String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(bytes);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private String escapeHtml(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '&' -> sb.append("&amp;");
                case '<' -> sb.append("&lt;");
                case '>' -> sb.append("&gt;");
                case '"' -> sb.append("&quot;");
                case '\'' -> sb.append("&#39;");
                default -> sb.append(c);
            }
        }
        return sb.toString();
    }

    private String escapeCssString(String s) {
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private static final class WorkerAggregate {
        final Worker worker;
        int present;
        int half;
        int absent;
        int leave;
        int otMinutes;

        WorkerAggregate(Worker worker) {
            this.worker = worker;
        }

        void add(int p, int h, int a, int l, int ot) {
            this.present += p;
            this.half += h;
            this.absent += a;
            this.leave += l;
            this.otMinutes += ot;
        }
    }
}
