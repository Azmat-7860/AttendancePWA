package com.attendance.audit;

import com.attendance.audit.repository.AuditLogRepository;
import com.attendance.audit.service.AuditService;
import com.attendance.auth.repository.RefreshTokenRepository;
import com.attendance.auth.service.JwtService;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.tenant.TenantContext;
import com.attendance.user.entity.Role;
import com.attendance.user.entity.User;
import com.attendance.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class AuditIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AuditService auditService;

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
    private User ownerA;
    private String ownerTokenA;
    private String ownerTokenB;

    @BeforeEach
    void setUp() {
        auditLogRepository.deleteAll();
        refreshTokenRepository.deleteAll();
        userRepository.deleteAll();
        organizationRepository.deleteAll();

        orgA = new Organization();
        orgA.setName("Audit Org A");
        orgA = organizationRepository.save(orgA);

        TenantContext.setTenantId(orgA.getId());
        try {
            ownerA = new User("ownerA@audit.test", "Owner A", Role.OWNER);
            ownerA = userRepository.save(ownerA);
        } finally {
            TenantContext.clear();
        }
        ownerTokenA = jwtService.generateAccessToken(ownerA.getId(), orgA.getId(), "OWNER", ownerA.getEmail());

        orgB = new Organization();
        orgB.setName("Audit Org B");
        orgB = organizationRepository.save(orgB);

        User ownerB;
        TenantContext.setTenantId(orgB.getId());
        try {
            ownerB = new User("ownerB@audit.test", "Owner B", Role.OWNER);
            ownerB = userRepository.save(ownerB);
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
    void returnsAuditHistoryForSameTenantAndHidesFromOtherTenant() throws Exception {
        UUID entityId = UUID.randomUUID();
        TenantContext.setTenantId(orgA.getId());
        try {
            auditService.record(
                    "attendance",
                    entityId,
                    "UPDATE",
                    ownerA.getId(),
                    Map.of("status", "ABSENT"),
                    Map.of("status", "PRESENT")
            );
        } finally {
            TenantContext.clear();
        }

        mockMvc.perform(get("/api/v1/audit")
                        .param("entity", "attendance")
                        .param("entityId", entityId.toString())
                        .header("Authorization", "Bearer " + ownerTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].action").value("UPDATE"))
                .andExpect(jsonPath("$[0].oldValue.status").value("ABSENT"))
                .andExpect(jsonPath("$[0].newValue.status").value("PRESENT"));

        mockMvc.perform(get("/api/v1/audit")
                        .param("entity", "attendance")
                        .param("entityId", entityId.toString())
                        .header("Authorization", "Bearer " + ownerTokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }
}
