package com.attendance.report;

import com.attendance.advance.entity.Advance;
import com.attendance.advance.repository.AdvanceRepository;
import com.attendance.attendance.entity.Attendance;
import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.attendance.repository.AttendanceRepository;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.org.OrganizationSettings;
import com.attendance.org.OrganizationSettingsRepository;
import com.attendance.payroll.service.PayrollCalculationService;
import com.attendance.payroll.serviceimpl.PayrollCalculationServiceImpl;
import com.attendance.report.dto.MonthlyPdfRequest;
import com.attendance.report.dto.MonthlyPdfResult;
import com.attendance.report.serviceimpl.MonthlyPdfGeneratorImpl;
import com.attendance.site.entity.Site;
import com.attendance.site.repository.SiteRepository;
import com.attendance.worker.entity.PayType;
import com.attendance.worker.entity.Worker;
import com.attendance.worker.entity.WorkerSite;
import com.attendance.worker.repository.WorkerRepository;
import com.attendance.worker.repository.WorkerSiteRepository;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;

class MonthlyPdfGeneratorTest {

    private UUID orgId;
    private Organization org;
    private OrganizationSettings settings;
    private List<Site> sites = List.of();
    private List<Worker> workers = List.of();
    private Map<UUID, List<WorkerSite>> workerSitesBySite = new HashMap<>();
    private Map<UUID, List<Attendance>> attendanceBySite = new HashMap<>();
    private List<Advance> advances = List.of();

    private MonthlyPdfGeneratorImpl generator;

    @BeforeEach
    void setUp() {
        orgId = UUID.randomUUID();
        org = new Organization();
        org.setId(orgId);
        org.setOrganizationId(orgId);
        org.setName("Apex Builders Pvt Ltd");
        org.setTimezone("Asia/Kolkata");

        settings = new OrganizationSettings();
        settings.setOrganizationId(orgId);
        settings.setWeekOffDay("SUNDAY");
        settings.setStandardHours(new BigDecimal("8.00"));
        settings.setOtMultiplier(new BigDecimal("1.50"));

        OrganizationRepository orgRepo = proxy(OrganizationRepository.class, (p, m, args) -> {
            if ("findById".equals(m.getName()) && orgId.equals(args[0])) {
                return Optional.of(org);
            }
            return Optional.empty();
        });

        OrganizationSettingsRepository settingsRepo = proxy(OrganizationSettingsRepository.class, (p, m, args) -> {
            if ("findByOrganizationIdAndDeletedAtIsNull".equals(m.getName()) && orgId.equals(args[0])) {
                return Optional.of(settings);
            }
            return Optional.empty();
        });

        SiteRepository siteRepo = proxy(SiteRepository.class, (p, m, args) -> {
            if ("findByOrganizationId".equals(m.getName()) && orgId.equals(args[0])) {
                return sites;
            }
            return List.of();
        });

        WorkerRepository workerRepo = proxy(WorkerRepository.class, (p, m, args) -> {
            if ("findByOrganizationId".equals(m.getName()) && orgId.equals(args[0])) {
                return workers;
            }
            return List.of();
        });

        WorkerSiteRepository workerSiteRepo = proxy(WorkerSiteRepository.class, (p, m, args) -> {
            if ("findByOrganizationIdAndSiteId".equals(m.getName()) && orgId.equals(args[0])) {
                return workerSitesBySite.getOrDefault((UUID) args[1], List.of());
            }
            return List.of();
        });

        AttendanceRepository attRepo = proxy(AttendanceRepository.class, (p, m, args) -> {
            if ("findByOrganizationIdAndSiteIdAndWorkDateBetweenAndDeletedAtIsNull".equals(m.getName())
                    && orgId.equals(args[0])) {
                return attendanceBySite.getOrDefault((UUID) args[1], List.of());
            }
            return List.of();
        });

        AdvanceRepository advRepo = proxy(AdvanceRepository.class, (p, m, args) -> {
            if ("findByOrganizationId".equals(m.getName()) && orgId.equals(args[0])) {
                return advances;
            }
            return List.of();
        });

        PayrollCalculationService payrollService = new PayrollCalculationServiceImpl();
        generator = new MonthlyPdfGeneratorImpl(
                orgRepo, settingsRepo, siteRepo, workerRepo, workerSiteRepo, attRepo, advRepo, payrollService
        );
    }

    @Test
    void generatesA4LandscapeMultilingualPdfWithoutWageSummaryByDefault() throws Exception {
        Site siteA = site("Site Alpha");
        Site siteB = site("Site Beta");

        Worker wEn = worker("Ramesh Kumar", PayType.DAILY, "600.00");
        Worker wHi = worker("राजेश कुमार", PayType.DAILY, "650.00");
        Worker wOr = worker("ସୁରେଶ ନାୟକ", PayType.DAILY, "550.00");

        YearMonth month = YearMonth.of(2026, 11);
        LocalDate from = month.atDay(1);

        sites = List.of(siteA, siteB);
        workers = List.of(wEn, wHi, wOr);
        workerSitesBySite.put(siteA.getId(), List.of(assignment(wEn, siteA, from), assignment(wHi, siteA, from)));
        workerSitesBySite.put(siteB.getId(), List.of(assignment(wOr, siteB, from)));

        attendanceBySite.put(siteA.getId(), List.of(
                att(wEn, siteA, LocalDate.of(2026, 11, 2), AttendanceStatus.PRESENT, 90),
                att(wEn, siteA, LocalDate.of(2026, 11, 3), AttendanceStatus.HALF_DAY, 0),
                att(wHi, siteA, LocalDate.of(2026, 11, 2), AttendanceStatus.PRESENT, 60),
                att(wHi, siteA, LocalDate.of(2026, 11, 4), AttendanceStatus.ABSENT, 0)
        ));
        attendanceBySite.put(siteB.getId(), List.of(
                att(wOr, siteB, LocalDate.of(2026, 11, 2), AttendanceStatus.PRESENT, 0),
                att(wOr, siteB, LocalDate.of(2026, 11, 5), AttendanceStatus.LEAVE, 0)
        ));

        Instant dataAsOf = Instant.parse("2026-12-01T00:30:00Z");
        MonthlyPdfResult result = generator.generate(new MonthlyPdfRequest(orgId, month, 2, dataAsOf));

        assertThat(result.pdfBytes()).isNotEmpty();
        assertThat(result.sha256Checksum()).hasSize(64);
        assertThat(result.siteCount()).isEqualTo(2);
        assertThat(result.totalWorkers()).isEqualTo(3);
        assertThat(result.totalPresentDays()).isEqualTo(3);
        assertThat(result.totalOvertimeHours()).isEqualByComparingTo("2.50");

        try (PDDocument doc = PDDocument.load(result.pdfBytes())) {
            assertThat(doc.getNumberOfPages()).isGreaterThanOrEqualTo(2);
            PDRectangle mediaBox = doc.getPage(0).getMediaBox();
            assertThat(mediaBox.getWidth()).isGreaterThan(mediaBox.getHeight());

            String text = new PDFTextStripper().getText(doc);
            assertThat(text).contains("Apex Builders Pvt Ltd");
            assertThat(text).contains("November 2026");
            assertThat(text).contains("Site Alpha");
            assertThat(text).contains("Site Beta");
            assertThat(text).contains("Ramesh Kumar");
            assertThat(text).contains("राजेश कुमार");
            assertThat(text).contains("ସୁରେଶ ନାୟକ");
            assertThat(text).contains("Data as of:");
            assertThat(text).contains("Report v2");
            assertThat(text).contains("Organization Totals:");
            assertThat(text).doesNotContain("Wage Summary");
        }
    }

    @Test
    void repeatsTableHeaderAcrossPagesForLargeSite() throws Exception {
        Site siteA = site("Large Site");
        YearMonth month = YearMonth.of(2026, 11);
        LocalDate from = month.atDay(1);

        List<Worker> manyWorkers = new ArrayList<>();
        List<WorkerSite> assignments = new ArrayList<>();
        for (int i = 1; i <= 45; i++) {
            Worker w = worker("Worker " + String.format("%02d", i), PayType.DAILY, "500.00");
            manyWorkers.add(w);
            assignments.add(assignment(w, siteA, from));
        }

        sites = List.of(siteA);
        workers = manyWorkers;
        workerSitesBySite.put(siteA.getId(), assignments);
        attendanceBySite.put(siteA.getId(), List.of());

        MonthlyPdfResult result = generator.generate(new MonthlyPdfRequest(orgId, month, 1, Instant.now()));

        try (PDDocument doc = PDDocument.load(result.pdfBytes())) {
            assertThat(doc.getNumberOfPages()).isGreaterThanOrEqualTo(2);
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setStartPage(2);
            stripper.setEndPage(2);
            String page2Text = stripper.getText(doc);
            assertThat(page2Text).contains("Worker");
            assertThat(page2Text).contains("Pay");
            assertThat(page2Text).contains("Page 2 of");
        }
    }

    @Test
    void includesWageSummaryPageWhenEnabled() throws Exception {
        Site siteA = site("Site Alpha");
        Worker wEn = worker("Ramesh Kumar", PayType.DAILY, "600.00");
        YearMonth month = YearMonth.of(2026, 11);
        LocalDate from = month.atDay(1);

        sites = List.of(siteA);
        workers = List.of(wEn);
        workerSitesBySite.put(siteA.getId(), List.of(assignment(wEn, siteA, from)));
        attendanceBySite.put(siteA.getId(), List.of(
                att(wEn, siteA, LocalDate.of(2026, 11, 2), AttendanceStatus.PRESENT, 0)
        ));

        MonthlyPdfResult result = generator.generate(
                new MonthlyPdfRequest(orgId, month, 1, Instant.now(), true)
        );

        try (PDDocument doc = PDDocument.load(result.pdfBytes())) {
            assertThat(doc.getNumberOfPages()).isEqualTo(2);
            String text = new PDFTextStripper().getText(doc);
            assertThat(text).contains("Wage Summary");
            assertThat(text).contains("Organization Wage Totals");
            assertThat(text).contains("600.00");
        }
    }

    @SuppressWarnings("unchecked")
    private <T> T proxy(Class<T> iface, InvocationHandler handler) {
        return (T) Proxy.newProxyInstance(iface.getClassLoader(), new Class<?>[]{iface}, handler);
    }

    private Site site(String name) {
        Site s = new Site(name, "Address");
        s.setId(UUID.randomUUID());
        s.setOrganizationId(orgId);
        return s;
    }

    private Worker worker(String name, PayType payType, String rate) {
        Worker w = new Worker(name, null, "Mason", payType, new BigDecimal(rate));
        w.setId(UUID.randomUUID());
        w.setOrganizationId(orgId);
        return w;
    }

    private WorkerSite assignment(Worker w, Site s, LocalDate from) {
        WorkerSite ws = new WorkerSite(w.getId(), s.getId(), from, null);
        ws.setId(UUID.randomUUID());
        ws.setOrganizationId(orgId);
        return ws;
    }

    private Attendance att(Worker w, Site s, LocalDate date, AttendanceStatus status, int otMinutes) {
        Attendance a = new Attendance();
        a.setId(UUID.randomUUID());
        a.setOrganizationId(orgId);
        a.setWorkerId(w.getId());
        a.setSiteId(s.getId());
        a.setWorkDate(date);
        a.setStatus(status);
        a.setOtMinutes(otMinutes);
        return a;
    }
}
