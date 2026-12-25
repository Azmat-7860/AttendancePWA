package com.attendance.security;

import com.attendance.audit.entity.AuditLog;
import com.attendance.audit.repository.AuditLogRepository;
import com.attendance.auth.service.JwtService;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.report.entity.MonthlyReport;
import com.attendance.report.entity.MonthlyReportStatus;
import com.attendance.report.entity.ReportRecipient;
import com.attendance.report.repository.MonthlyReportRepository;
import com.attendance.report.repository.ReportRecipientRepository;
import com.attendance.site.entity.Site;
import com.attendance.site.repository.SiteRepository;
import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.entity.PayrollPeriodStatus;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.tenant.TenantContext;
import com.attendance.user.entity.Role;
import com.attendance.user.entity.User;
import com.attendance.user.repository.UserRepository;
import com.attendance.worker.entity.PayType;
import com.attendance.worker.entity.Worker;
import com.attendance.worker.repository.WorkerRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@TestPropertySource(properties = {
        "app.security.cors-allowed-origins=https://app.example.com",
        "app.security.hsts-enabled=true",
        "app.security.rate-limit-enabled=false",
        "app.auth.dev-login-enabled=false",
        "app.report.scheduler-enabled=false"
})
class CrossTenantAccessIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private OrganizationRepository organizationRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private SiteRepository siteRepository;

    @Autowired
    private WorkerRepository workerRepository;

    @Autowired
    private PayrollPeriodRepository payrollPeriodRepository;

    @Autowired
    private ReportRecipientRepository reportRecipientRepository;

    @Autowired
    private MonthlyReportRepository monthlyReportRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    private Organization orgA;
    private Organization orgB;
    private User ownerA;
    private User supervisorA;
    private User ownerB;
    private Site siteA;
    private Worker workerA;
    private PayrollPeriod periodA;
    private AuditLog auditA;
    private String tokenOwnerB;

    @BeforeEach
    void setUp() {
        TenantContext.clear();
        auditLogRepository.deleteAll();
        monthlyReportRepository.deleteAll();
        reportRecipientRepository.deleteAll();
        payrollPeriodRepository.deleteAll();
        workerRepository.deleteAll();
        siteRepository.deleteAll();
        userRepository.deleteAll();
        organizationRepository.deleteAll();

        orgA = new Organization();
        orgA.setName("Tenant A Builders");
        orgA = organizationRepository.save(orgA);

        orgB = new Organization();
        orgB.setName("Tenant B Contractors");
        orgB = organizationRepository.save(orgB);

        TenantContext.setTenantId(orgA.getId());
        ownerA = new User("owner-a@example.com", "Owner A", Role.OWNER);
        ownerA.setOrganizationId(orgA.getId());
        ownerA = userRepository.save(ownerA);

        supervisorA = new User("sup-a@example.com", "Supervisor A", Role.SUPERVISOR);
        supervisorA.setOrganizationId(orgA.getId());
        supervisorA = userRepository.save(supervisorA);

        siteA = siteRepository.save(new Site("Org A Site", "Delhi"));
        workerA = workerRepository.save(new Worker("Org A Worker", "9999999999", "Mason", PayType.DAILY, new BigDecimal("600.00")));

        periodA = new PayrollPeriod();
        periodA.setOrganizationId(orgA.getId());
        periodA.setStartDate(LocalDate.of(2026, 11, 1));
        periodA.setEndDate(LocalDate.of(2026, 11, 30));
        periodA.setStatus(PayrollPeriodStatus.OPEN);
        periodA = payrollPeriodRepository.save(periodA);

        ReportRecipient recipientA = new ReportRecipient("acc-a@example.com", "Acc A", true);
        recipientA.setOrganizationId(orgA.getId());
        reportRecipientRepository.save(recipientA);

        MonthlyReport reportA = new MonthlyReport();
        reportA.setOrganizationId(orgA.getId());
        reportA.setPeriodMonth("2026-11");
        reportA.setVersion(1);
        reportA.setStatus(MonthlyReportStatus.FAILED);
        reportA.setPdfData(new byte[]{1, 2, 3});
        reportA.setChecksum("a".repeat(64));
        reportA.setGeneratedAt(Instant.now());
        reportA.setLastError("Sample error");
        monthlyReportRepository.save(reportA);

        auditA = new AuditLog();
        auditA.setOrganizationId(orgA.getId());
        auditA.setEntity("site");
        auditA.setEntityId(siteA.getId());
        auditA.setAction("CREATE");
        auditA.setUserId(ownerA.getId());
        auditA.setNewValue(Map.of("name", "Org A Site"));
        auditA = auditLogRepository.save(auditA);

        TenantContext.setTenantId(orgB.getId());
        ownerB = new User("owner-b@example.com", "Owner B", Role.OWNER);
        ownerB.setOrganizationId(orgB.getId());
        ownerB = userRepository.save(ownerB);
        TenantContext.clear();

        tokenOwnerB = jwtService.generateAccessToken(
                ownerB.getId(), orgB.getId(), ownerB.getRole().name(), ownerB.getEmail());
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void tenantBCannotAccessOrMutateTenantADataAcrossAnyEndpoint() throws Exception {
        // /me returns only Org B's identity
        mockMvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.organizationId").value(orgB.getId().toString()));

        // Users endpoints
        mockMvc.perform(get("/api/v1/users").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(ownerB.getId().toString()));

        mockMvc.perform(put("/api/v1/users/{id}/role", supervisorA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"OWNER\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/v1/users/{id}", supervisorA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/v1/users/{id}/reactivate", supervisorA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        // Sites endpoints
        mockMvc.perform(get("/api/v1/sites").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/v1/sites/{id}", siteA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/v1/sites/{id}", siteA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Hijacked\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/v1/sites/{id}", siteA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        // Workers endpoints
        mockMvc.perform(get("/api/v1/workers").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/v1/workers/{id}", workerA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/v1/workers/{id}", workerA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Hijacked\",\"payType\":\"DAILY\",\"rate\":100}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/v1/workers/{id}", workerA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/v1/workers/{id}/sites", workerA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"siteId\":\"" + siteA.getId() + "\",\"fromDate\":\"2026-11-01\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/workers/{id}/sites", workerA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/workers/by-site/{siteId}", siteA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        // Sync pull & push cannot see or reference Tenant A's data
        mockMvc.perform(get("/api/v1/sync/pull")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes", hasSize(0)));

        UUID mutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();
        String pushBody = """
                {
                  "mutations": [
                    {
                      "mutationId": "%s",
                      "entity": "attendance",
                      "entityId": "%s",
                      "op": "upsert",
                      "baseVersion": null,
                      "clientUpdatedAt": "2026-11-05T10:00:00Z",
                      "payload": {
                        "workerId": "%s",
                        "siteId": "%s",
                        "workDate": "2026-11-05",
                        "status": "PRESENT",
                        "otMinutes": 0
                      }
                    }
                  ]
                }
                """.formatted(mutationId, attendanceId, workerA.getId(), siteA.getId());

        mockMvc.perform(post("/api/v1/sync/push")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("REJECTED"));

        // Payroll periods endpoints
        mockMvc.perform(get("/api/v1/payroll/periods")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(post("/api/v1/payroll/periods/{id}/lock", periodA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/v1/payroll/periods/{id}/unlock", periodA.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isBadRequest());

        // Payroll report endpoint
        mockMvc.perform(get("/api/v1/reports/payroll")
                        .param("from", "2026-11-01")
                        .param("to", "2026-11-30")
                        .param("siteId", siteA.getId().toString())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.workers", hasSize(0)));

        // Report recipients & monthly reports endpoints
        mockMvc.perform(get("/api/v1/settings/report-recipients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/v1/reports/monthly")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/v1/reports/monthly/2026-11/pdf")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/v1/reports/monthly/failed")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        // Audit endpoint
        mockMvc.perform(get("/api/v1/audit")
                        .param("entity", "site")
                        .param("entityId", siteA.getId().toString())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void securityHeadersHstsCorsAndDevLoginDisabledAreEnforced() throws Exception {
        // Security headers & HSTS on HTTPS request
        mockMvc.perform(get("/health").secure(true))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"))
                .andExpect(header().string("Permissions-Policy", "camera=(), microphone=(), geolocation=()"))
                .andExpect(header().string("Strict-Transport-Security", containsString("max-age=31536000")));

        // CORS allows configured origin and rejects unknown origin
        mockMvc.perform(options("/api/v1/sites")
                        .header(HttpHeaders.ORIGIN, "https://app.example.com")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "https://app.example.com"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));

        mockMvc.perform(options("/api/v1/sites")
                        .header(HttpHeaders.ORIGIN, "https://evil.example.com")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isForbidden());

        // Dev login is disabled when app.auth.dev-login-enabled=false
        mockMvc.perform(post("/api/v1/auth/dev-login"))
                .andExpect(status().isUnauthorized());

        // Actuator health is public without details; actuator metrics requires OWNER
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.components").doesNotExist());

        mockMvc.perform(get("/actuator/metrics"))
                .andExpect(status().isUnauthorized());

        String supTokenA = jwtService.generateAccessToken(
                supervisorA.getId(), orgA.getId(), supervisorA.getRole().name(), supervisorA.getEmail());
        mockMvc.perform(get("/actuator/metrics").header(HttpHeaders.AUTHORIZATION, "Bearer " + supTokenA))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/actuator/metrics").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOwnerB))
                .andExpect(status().isOk());
    }
}
