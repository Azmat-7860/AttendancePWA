package com.attendance.sync;

import com.attendance.attendance.repository.AttendanceRepository;
import com.attendance.auth.repository.RefreshTokenRepository;
import com.attendance.auth.service.JwtService;
import com.attendance.org.Organization;
import com.attendance.org.OrganizationRepository;
import com.attendance.site.entity.Site;
import com.attendance.site.repository.SiteRepository;
import com.attendance.sync.entity.PayrollPeriod;
import com.attendance.sync.entity.PayrollPeriodStatus;
import com.attendance.sync.repository.PayrollPeriodRepository;
import com.attendance.sync.repository.ProcessedMutationRepository;
import com.attendance.tenant.TenantContext;
import com.attendance.user.entity.Role;
import com.attendance.user.entity.User;
import com.attendance.user.repository.UserRepository;
import com.attendance.worker.entity.PayType;
import com.attendance.worker.entity.Worker;
import com.attendance.worker.repository.WorkerRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class SyncIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private OrganizationRepository organizationRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private SiteRepository siteRepository;

    @Autowired
    private WorkerRepository workerRepository;

    @Autowired
    private AttendanceRepository attendanceRepository;

    @Autowired
    private PayrollPeriodRepository payrollPeriodRepository;

    @Autowired
    private ProcessedMutationRepository processedMutationRepository;

    @Autowired
    private JwtService jwtService;

    private Organization orgA;
    private Organization orgB;
    private User ownerA;
    private User supervisorA;
    private User ownerB;
    private String ownerTokenA;
    private String supervisorTokenA;
    private String ownerTokenB;
    private Site siteA;
    private Worker workerA;

    @BeforeEach
    void setUp() {
        processedMutationRepository.deleteAll();
        attendanceRepository.deleteAll();
        payrollPeriodRepository.deleteAll();
        workerRepository.deleteAll();
        siteRepository.deleteAll();
        refreshTokenRepository.deleteAll();
        userRepository.deleteAll();
        organizationRepository.deleteAll();

        orgA = new Organization();
        orgA.setName("Acme Builders");
        orgA = organizationRepository.save(orgA);

        TenantContext.setTenantId(orgA.getId());
        try {
            ownerA = userRepository.save(new User("owner@acme.example.com", "Alice Owner", Role.OWNER));
            supervisorA = userRepository.save(new User("sup@acme.example.com", "Bob Supervisor", Role.SUPERVISOR));
            siteA = siteRepository.save(new Site("Metro Site", "Sector 1"));
            workerA = workerRepository.save(new Worker("Ramesh", "9999999999", "Mason", PayType.DAILY, new BigDecimal("600.00")));
        } finally {
            TenantContext.clear();
        }

        ownerTokenA = jwtService.generateAccessToken(ownerA.getId(), orgA.getId(), "OWNER", ownerA.getEmail());
        supervisorTokenA = jwtService.generateAccessToken(supervisorA.getId(), orgA.getId(), "SUPERVISOR", supervisorA.getEmail());

        orgB = new Organization();
        orgB.setName("Beta Construction");
        orgB = organizationRepository.save(orgB);

        TenantContext.setTenantId(orgB.getId());
        try {
            ownerB = userRepository.save(new User("owner@beta.example.com", "Brian Beta", Role.OWNER));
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
    @DisplayName("Unauthenticated sync requests return 401 ProblemDetail")
    void unauthenticatedRequestsRejected() throws Exception {
        mockMvc.perform(get("/api/v1/sync/pull"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/sync/push")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mutations\":[]}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Batch exceeding 50 mutations returns 400 RFC 7807 validation error")
    void batchOver50Rejected() throws Exception {
        ObjectNode root = objectMapper.createObjectNode();
        ArrayNode mutations = root.putArray("mutations");
        for (int i = 0; i < 51; i++) {
            ObjectNode m = mutations.addObject();
            m.put("mutationId", UUID.randomUUID().toString());
            m.put("entity", "worker");
            m.put("entityId", UUID.randomUUID().toString());
            m.put("op", "upsert");
            m.put("clientTime", Instant.now().toString());
            m.putObject("payload").put("name", "W" + i).put("payType", "DAILY").put("rate", 500);
        }

        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + ownerTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(root)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Validation Error"));
    }

    @Test
    @DisplayName("Duplicate mutationId is idempotent across pushes")
    void duplicateMutationIdIsIdempotent() throws Exception {
        UUID mutationId = UUID.randomUUID();
        UUID attendanceId = UUID.randomUUID();

        String body = pushBody(mutationJson(
                mutationId, "attendance", attendanceId, "upsert", null,
                Instant.now(),
                objectMapper.createObjectNode()
                        .put("workerId", workerA.getId().toString())
                        .put("siteId", siteA.getId().toString())
                        .put("workDate", "2026-11-18")
                        .put("status", "PRESENT")
                        .put("otMinutes", 60)
        ));

        MvcResult first = mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"))
                .andReturn();

        long serverVersion = objectMapper.readTree(first.getResponse().getContentAsString())
                .at("/results/0/serverRecord/serverVersion").asLong();

        // Replay exact same mutationId
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"))
                .andExpect(jsonPath("$.results[0].serverRecord.serverVersion").value(serverVersion));
    }

    @Test
    @DisplayName("Stale baseVersion on attendance returns conflict and preserves server record")
    void staleBaseVersionConflict() throws Exception {
        UUID attendanceId = UUID.randomUUID();

        // 1. Create attendance
        MvcResult created = mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "upsert", null,
                                Instant.now(),
                                objectMapper.createObjectNode()
                                        .put("workerId", workerA.getId().toString())
                                        .put("siteId", siteA.getId().toString())
                                        .put("workDate", "2026-11-19")
                                        .put("status", "PRESENT")
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        long v1 = objectMapper.readTree(created.getResponse().getContentAsString())
                .at("/results/0/serverRecord/serverVersion").asLong();

        // 2. Update with matching baseVersion -> applied, gets v2
        MvcResult updated = mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "upsert", v1,
                                Instant.now(),
                                objectMapper.createObjectNode()
                                        .put("workerId", workerA.getId().toString())
                                        .put("siteId", siteA.getId().toString())
                                        .put("workDate", "2026-11-19")
                                        .put("status", "HALF_DAY")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"))
                .andReturn();

        long v2 = objectMapper.readTree(updated.getResponse().getContentAsString())
                .at("/results/0/serverRecord/serverVersion").asLong();
        assertThat(v2).isGreaterThan(v1);

        // 3. Another device sends stale baseVersion = v1 -> conflict, server keeps HALF_DAY
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "upsert", v1,
                                Instant.now(),
                                objectMapper.createObjectNode()
                                        .put("workerId", workerA.getId().toString())
                                        .put("siteId", siteA.getId().toString())
                                        .put("workDate", "2026-11-19")
                                        .put("status", "ABSENT")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("conflict"))
                .andExpect(jsonPath("$.results[0].reason").value("STALE_VERSION"))
                .andExpect(jsonPath("$.results[0].serverRecord.serverVersion").value(v2))
                .andExpect(jsonPath("$.results[0].serverRecord.data.status").value("HALF_DAY"));
    }

    @Test
    @DisplayName("Out-of-order worker LWW keeps newer write")
    void outOfOrderWorkerLww() throws Exception {
        UUID workerId = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-11-18T10:00:00Z");
        Instant t2 = Instant.parse("2026-11-18T12:00:00Z");

        // Newer write arrives first (t2)
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + ownerTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "worker", workerId, "upsert", null, t2,
                                objectMapper.createObjectNode()
                                        .put("name", "Newer Name")
                                        .put("payType", "DAILY")
                                        .put("rate", 750.00)
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"));

        // Older write arrives out of order (t1 < t2) -> server keeps Newer Name
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + ownerTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "worker", workerId, "upsert", null, t1,
                                objectMapper.createObjectNode()
                                        .put("name", "Older Name")
                                        .put("payType", "DAILY")
                                        .put("rate", 500.00)
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"))
                .andExpect(jsonPath("$.results[0].serverRecord.data.name").value("Newer Name"));
    }

    @Test
    @DisplayName("Locked period rejects supervisor with PERIOD_LOCKED and allows owner")
    void lockedPeriodEnforcement() throws Exception {
        TenantContext.setTenantId(orgA.getId());
        try {
            PayrollPeriod locked = new PayrollPeriod();
            locked.setStartDate(LocalDate.of(2026, 10, 1));
            locked.setEndDate(LocalDate.of(2026, 10, 31));
            locked.setStatus(PayrollPeriodStatus.LOCKED);
            locked.setLockedBy(ownerA.getId());
            payrollPeriodRepository.save(locked);
        } finally {
            TenantContext.clear();
        }

        UUID attendanceId = UUID.randomUUID();
        ObjectNode payload = objectMapper.createObjectNode()
                .put("workerId", workerA.getId().toString())
                .put("siteId", siteA.getId().toString())
                .put("workDate", "2026-10-15")
                .put("status", "PRESENT");

        // Supervisor rejected
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "upsert", null, Instant.now(), payload
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("rejected"))
                .andExpect(jsonPath("$.results[0].reason").value("PERIOD_LOCKED"));

        // Owner allowed
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + ownerTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "upsert", null, Instant.now(), payload
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"));
    }

    @Test
    @DisplayName("Pull returns paginated changes including soft-delete tombstones")
    void pullIncludesTombstonesAndPaginates() throws Exception {
        UUID attendanceId = UUID.randomUUID();

        // Create attendance
        MvcResult created = mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "upsert", null,
                                Instant.now(),
                                objectMapper.createObjectNode()
                                        .put("workerId", workerA.getId().toString())
                                        .put("siteId", siteA.getId().toString())
                                        .put("workDate", "2026-11-20")
                                        .put("status", "PRESENT")
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        long v1 = objectMapper.readTree(created.getResponse().getContentAsString())
                .at("/results/0/serverRecord/serverVersion").asLong();

        // Soft delete attendance
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + supervisorTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", attendanceId, "delete", v1,
                                Instant.now(), null
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("applied"))
                .andExpect(jsonPath("$.results[0].serverRecord.deletedAt").isNotEmpty());

        // Pull page 1 with limit=1 (should get siteA or workerA, hasMore=true)
        MvcResult page1 = mockMvc.perform(get("/api/v1/sync/pull?cursor=0&limit=1")
                        .header("Authorization", "Bearer " + ownerTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasMore").value(true))
                .andExpect(jsonPath("$.changes.length()").value(1))
                .andReturn();

        long cursor1 = objectMapper.readTree(page1.getResponse().getContentAsString()).get("nextCursor").asLong();

        // Pull from v1 (should include tombstoned attendance)
        mockMvc.perform(get("/api/v1/sync/pull?cursor=" + v1 + "&limit=50")
                        .header("Authorization", "Bearer " + ownerTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes[0].id").value(attendanceId.toString()))
                .andExpect(jsonPath("$.changes[0].deletedAt").isNotEmpty())
                .andExpect(jsonPath("$.hasMore").value(false));

        assertThat(cursor1).isGreaterThan(0);
    }

    @Test
    @DisplayName("Cross-tenant isolation: Org B cannot pull Org A data or mutate Org A worker/site")
    void crossTenantIsolation() throws Exception {
        // Org B pulls from cursor=0 -> should see 0 changes (Org A's siteA/workerA are invisible)
        mockMvc.perform(get("/api/v1/sync/pull?cursor=0&limit=100")
                        .header("Authorization", "Bearer " + ownerTokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changes.length()").value(0));

        // Org B tries to mark attendance referencing Org A's workerA and siteA -> rejected NOT_FOUND
        mockMvc.perform(post("/api/v1/sync/push")
                        .header("Authorization", "Bearer " + ownerTokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(pushBody(mutationJson(
                                UUID.randomUUID(), "attendance", UUID.randomUUID(), "upsert", null,
                                Instant.now(),
                                objectMapper.createObjectNode()
                                        .put("workerId", workerA.getId().toString())
                                        .put("siteId", siteA.getId().toString())
                                        .put("workDate", "2026-11-21")
                                        .put("status", "PRESENT")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("rejected"))
                .andExpect(jsonPath("$.results[0].reason").value("NOT_FOUND"));
    }

    private String pushBody(ObjectNode mutation) throws Exception {
        ObjectNode root = objectMapper.createObjectNode();
        root.putArray("mutations").add(mutation);
        return objectMapper.writeValueAsString(root);
    }

    private ObjectNode mutationJson(
            UUID mutationId,
            String entity,
            UUID entityId,
            String op,
            Long baseVersion,
            Instant clientTime,
            JsonNode payload
    ) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("mutationId", mutationId.toString());
        node.put("entity", entity);
        node.put("entityId", entityId.toString());
        node.put("op", op);
        if (baseVersion != null) {
            node.put("baseVersion", baseVersion);
        } else {
            node.putNull("baseVersion");
        }
        node.put("clientTime", clientTime.toString());
        if (payload != null) {
            node.set("payload", payload);
        } else {
            node.putNull("payload");
        }
        return node;
    }
}
