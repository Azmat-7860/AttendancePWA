package com.attendance.payroll;

import com.attendance.audit.repository.AuditLogRepository;
import com.attendance.auth.repository.RefreshTokenRepository;
import com.attendance.auth.service.JwtService;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.payroll.dto.CreatePayrollPeriodRequest;
import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.tenant.TenantContext;
import com.attendance.user.entity.Role;
import com.attendance.user.entity.User;
import com.attendance.user.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.LocalDate;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class PayrollPeriodIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private PayrollPeriodRepository payrollPeriodRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private OrganizationRepository organizationRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private JwtService jwtService;

    private Organization orgA;
    private Organization orgB;
    private String ownerTokenA;
    private String supervisorTokenA;
    private String ownerTokenB;

    @BeforeEach
    void setUp() {
        auditLogRepository.deleteAll();
        payrollPeriodRepository.deleteAll();
        refreshTokenRepository.deleteAll();
        userRepository.deleteAll();
        organizationRepository.deleteAll();

        orgA = new Organization();
        orgA.setName("Period Org A");
        orgA = organizationRepository.save(orgA);

        User ownerA;
        User supervisorA;
        TenantContext.setTenantId(orgA.getId());
        try {
            ownerA = userRepository.save(new User("ownerA@period.test", "Owner A", Role.OWNER));
            supervisorA = userRepository.save(new User("supA@period.test", "Supervisor A", Role.SUPERVISOR));
        } finally {
            TenantContext.clear();
        }
        ownerTokenA = jwtService.generateAccessToken(ownerA.getId(), orgA.getId(), "OWNER", ownerA.getEmail());
        supervisorTokenA = jwtService.generateAccessToken(
                supervisorA.getId(), orgA.getId(), "SUPERVISOR", supervisorA.getEmail()
        );

        orgB = new Organization();
        orgB.setName("Period Org B");
        orgB = organizationRepository.save(orgB);

        User ownerB;
        TenantContext.setTenantId(orgB.getId());
        try {
            ownerB = userRepository.save(new User("ownerB@period.test", "Owner B", Role.OWNER));
        } finally {
            TenantContext.clear();
        }
        ownerTokenB = jwtService.generateAccessToken(ownerB.getId(), orgB.getId(), "OWNER", ownerB.getEmail());
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void ownerCanCreateLockUnlockAndSupervisorIsForbiddenAndCrossTenantBlocked() throws Exception {
        CreatePayrollPeriodRequest request = new CreatePayrollPeriodRequest(
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30)
        );

        // Supervisor cannot create period
        mockMvc.perform(post("/api/v1/payroll/periods")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());

        // Owner creates period
        String createdJson = mockMvc.perform(post("/api/v1/payroll/periods")
                        .header("Authorization", "Bearer " + ownerTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andReturn()
                .getResponse()
                .getContentAsString();

        PayrollPeriod created = objectMapper.readValue(createdJson, PayrollPeriod.class);

        // Supervisor cannot lock period
        mockMvc.perform(post("/api/v1/payroll/periods/{id}/lock", created.getId())
                        .header("Authorization", "Bearer " + supervisorTokenA))
                .andExpect(status().isForbidden());

        // Owner B cannot lock Org A's period
        mockMvc.perform(post("/api/v1/payroll/periods/{id}/lock", created.getId())
                        .header("Authorization", "Bearer " + ownerTokenB))
                .andExpect(status().is4xxClientError());

        // Owner A locks period
        mockMvc.perform(post("/api/v1/payroll/periods/{id}/lock", created.getId())
                        .header("Authorization", "Bearer " + ownerTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("LOCKED"));

        // Owner A unlocks period
        mockMvc.perform(post("/api/v1/payroll/periods/{id}/unlock", created.getId())
                        .header("Authorization", "Bearer " + ownerTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OPEN"));

        // Audit history recorded CREATE, LOCK, UNLOCK
        mockMvc.perform(get("/api/v1/audit")
                        .param("entity", "payroll_period")
                        .param("entityId", created.getId().toString())
                        .header("Authorization", "Bearer " + ownerTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));
    }
}
