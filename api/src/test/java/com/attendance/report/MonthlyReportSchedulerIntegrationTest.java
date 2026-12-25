package com.attendance.report;

import com.attendance.email.EmailMessage;
import com.attendance.email.EmailSender;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.org.OrganizationSettings;
import com.attendance.org.OrganizationSettingsRepository;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.entity.ReportRecipient;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.repository.ReportRecipientRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@TestPropertySource(properties = {
        "app.report.cron-secret=test-cron-secret",
        "app.report.scheduler-enabled=false"
})
class MonthlyReportSchedulerIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private OrganizationRepository organizationRepository;

    @Autowired
    private OrganizationSettingsRepository organizationSettingsRepository;

    @Autowired
    private ReportRecipientRepository reportRecipientRepository;

    @Autowired
    private MonthlyReportRepository monthlyReportRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockBean
    private EmailSender emailSender;

    private Organization org;
    private Instant orgCreatedAt;

    @BeforeEach
    void setUp() {
        monthlyReportRepository.deleteAll();
        reportRecipientRepository.deleteAll();
        organizationSettingsRepository.deleteAll();
        organizationRepository.deleteAll();
        jdbcTemplate.update("DELETE FROM shedlock");

        orgCreatedAt = Instant.now().minus(45, ChronoUnit.DAYS);
        org = new Organization();
        org.setName("Scheduler Test Org");
        org.setTimezone("Asia/Kolkata");
        org.setCreatedAt(orgCreatedAt);
        org = organizationRepository.save(org);

        jdbcTemplate.update(
                "UPDATE organizations SET created_at = ? WHERE id = ?",
                java.sql.Timestamp.from(orgCreatedAt),
                org.getId()
        );

        OrganizationSettings settings = new OrganizationSettings();
        settings.setOrganizationId(org.getId());
        settings.setReportRunTime(LocalTime.of(0, 0));
        organizationSettingsRepository.save(settings);

        ReportRecipient recipient = new ReportRecipient();
        recipient.setOrganizationId(org.getId());
        recipient.setEmail("accountant@example.com");
        recipient.setName("Accountant");
        recipient.setActive(true);
        reportRecipientRepository.save(recipient);
    }

    @Test
    void cronEndpointRequiresValidSecretAndSendsOnceAcrossRepeatCalls() throws Exception {
        mockMvc.perform(post("/api/v1/jobs/monthly-reports/run"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/jobs/monthly-reports/run")
                        .header("X-Cron-Secret", "wrong-secret"))
                .andExpect(status().isUnauthorized());

        ZoneId zone = ZoneId.of("Asia/Kolkata");
        YearMonth start = YearMonth.from(orgCreatedAt.atZone(zone));
        YearMonth end = YearMonth.now(zone).minusMonths(1);
        int expectedMonths = 0;
        for (YearMonth m = start; !m.isAfter(end); m = m.plusMonths(1)) {
            expectedMonths++;
        }

        mockMvc.perform(post("/api/v1/jobs/monthly-reports/run")
                        .header("X-Cron-Secret", "test-cron-secret"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.organizationsChecked").value(1))
                .andExpect(jsonPath("$.reportsTriggered").value(expectedMonths))
                .andExpect(jsonPath("$.reportsFailed").value(0));

        // Clear ShedLock row to simulate a second instance / later cron tick and verify DB idempotency
        jdbcTemplate.update("DELETE FROM shedlock");

        mockMvc.perform(post("/api/v1/jobs/monthly-reports/run")
                        .header("X-Cron-Secret", "test-cron-secret"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reportsTriggered").value(0));

        List<MonthlyReport> saved = monthlyReportRepository
                .findByOrganizationIdAndDeletedAtIsNullOrderByPeriodMonthDescVersionDesc(org.getId());
        assertThat(saved).hasSize(expectedMonths);
        assertThat(saved).allMatch(r -> r.getStatus() == MonthlyReportStatus.SENT);
        verify(emailSender, times(expectedMonths)).send(any(EmailMessage.class));
    }
}
