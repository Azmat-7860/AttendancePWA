package com.attendance.sync.serviceimpl;

import com.attendance.attendance.entity.AttendanceStatus;
import com.attendance.sync.dto.SyncPullResponse;
import com.attendance.sync.dto.SyncRecordDto;
import com.attendance.sync.service.SyncStore;
import com.attendance.worker.entity.PayType;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Component
public class JdbcSyncStore implements SyncStore {

    private static final Map<String, String> ENTITY_TABLES = Map.of(
            "site", "sites",
            "worker", "workers",
            "worker_site", "worker_sites",
            "attendance", "attendance",
            "advance", "advances",
            "payment", "payments"
    );

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcSyncStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<SyncRecordDto> findRecord(UUID organizationId, String entity, UUID entityId) {
        String table = tableFor(entity);
        if (table == null) {
            return Optional.empty();
        }
        String sql = "SELECT * FROM " + table + " WHERE id = :id AND organization_id = :orgId";
        List<SyncRecordDto> rows = jdbc.query(
                sql,
                new MapSqlParameterSource()
                        .addValue("id", entityId)
                        .addValue("orgId", organizationId),
                mapperFor(entity)
        );
        return rows.stream().findFirst();
    }

    @Override
    public boolean existsInTenant(UUID organizationId, String entity, UUID entityId) {
        String table = tableFor(entity);
        if (table == null) {
            return false;
        }
        String sql = "SELECT COUNT(*) FROM " + table + " WHERE id = :id AND organization_id = :orgId";
        Integer count = jdbc.queryForObject(
                sql,
                new MapSqlParameterSource()
                        .addValue("id", entityId)
                        .addValue("orgId", organizationId),
                Integer.class
        );
        return count != null && count > 0;
    }

    @Override
    public Optional<SyncRecordDto> findAttendanceByNaturalKey(
            UUID organizationId,
            UUID workerId,
            UUID siteId,
            LocalDate workDate
    ) {
        String sql = """
                SELECT * FROM attendance
                WHERE organization_id = :orgId
                  AND worker_id = :workerId
                  AND site_id = :siteId
                  AND work_date = :workDate
                """;
        List<SyncRecordDto> rows = jdbc.query(
                sql,
                new MapSqlParameterSource()
                        .addValue("orgId", organizationId)
                        .addValue("workerId", workerId)
                        .addValue("siteId", siteId)
                        .addValue("workDate", Date.valueOf(workDate)),
                mapperFor("attendance")
        );
        return rows.stream().findFirst();
    }

    @Override
    public SyncRecordDto insertAttendance(
            UUID organizationId,
            UUID id,
            UUID workerId,
            UUID siteId,
            LocalDate workDate,
            AttendanceStatus status,
            Instant inTime,
            Instant outTime,
            int otMinutes,
            String note,
            UUID markedBy,
            Instant updatedAt
    ) {
        String sql = """
                INSERT INTO attendance (
                    id, organization_id, worker_id, site_id, work_date, status,
                    in_time, out_time, ot_minutes, note, marked_by,
                    created_at, updated_at, server_version
                ) VALUES (
                    :id, :orgId, :workerId, :siteId, :workDate, :status,
                    :inTime, :outTime, :otMinutes, :note, :markedBy,
                    :now, :now, nextval('server_version_seq')
                )
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("workerId", workerId)
                .addValue("siteId", siteId)
                .addValue("workDate", Date.valueOf(workDate))
                .addValue("status", status.name())
                .addValue("inTime", toTimestamp(inTime), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("outTime", toTimestamp(outTime), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("otMinutes", otMinutes)
                .addValue("note", note, Types.VARCHAR)
                .addValue("markedBy", markedBy, Types.OTHER)
                .addValue("now", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("attendance"));
    }

    @Override
    public SyncRecordDto updateAttendance(
            UUID organizationId,
            UUID id,
            AttendanceStatus status,
            Instant inTime,
            Instant outTime,
            int otMinutes,
            String note,
            UUID markedBy,
            Instant updatedAt
    ) {
        String sql = """
                UPDATE attendance
                SET status = :status,
                    in_time = :inTime,
                    out_time = :outTime,
                    ot_minutes = :otMinutes,
                    note = :note,
                    marked_by = :markedBy,
                    deleted_at = NULL,
                    updated_at = :updatedAt,
                    server_version = nextval('server_version_seq')
                WHERE id = :id AND organization_id = :orgId
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("status", status.name())
                .addValue("inTime", toTimestamp(inTime), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("outTime", toTimestamp(outTime), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("otMinutes", otMinutes)
                .addValue("note", note, Types.VARCHAR)
                .addValue("markedBy", markedBy, Types.OTHER)
                .addValue("updatedAt", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("attendance"));
    }

    @Override
    public SyncRecordDto insertSite(
            UUID organizationId,
            UUID id,
            String name,
            String address,
            boolean active,
            Instant updatedAt
    ) {
        String sql = """
                INSERT INTO sites (
                    id, organization_id, name, address, active,
                    created_at, updated_at, server_version
                ) VALUES (
                    :id, :orgId, :name, :address, :active,
                    :now, :now, nextval('server_version_seq')
                )
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("name", name)
                .addValue("address", address, Types.VARCHAR)
                .addValue("active", active)
                .addValue("now", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("site"));
    }

    @Override
    public SyncRecordDto updateSite(
            UUID organizationId,
            UUID id,
            String name,
            String address,
            boolean active,
            Instant updatedAt
    ) {
        String sql = """
                UPDATE sites
                SET name = :name,
                    address = :address,
                    active = :active,
                    deleted_at = NULL,
                    updated_at = :updatedAt,
                    server_version = nextval('server_version_seq')
                WHERE id = :id AND organization_id = :orgId
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("name", name)
                .addValue("address", address, Types.VARCHAR)
                .addValue("active", active)
                .addValue("updatedAt", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("site"));
    }

    @Override
    public SyncRecordDto insertWorker(
            UUID organizationId,
            UUID id,
            String name,
            String phone,
            String photoKey,
            String skill,
            PayType payType,
            BigDecimal rate,
            boolean active,
            Instant updatedAt
    ) {
        String sql = """
                INSERT INTO workers (
                    id, organization_id, name, phone, photo_key, skill, pay_type, rate, active,
                    created_at, updated_at, server_version
                ) VALUES (
                    :id, :orgId, :name, :phone, :photoKey, :skill, :payType, :rate, :active,
                    :now, :now, nextval('server_version_seq')
                )
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("name", name)
                .addValue("phone", phone, Types.VARCHAR)
                .addValue("photoKey", photoKey, Types.VARCHAR)
                .addValue("skill", skill, Types.VARCHAR)
                .addValue("payType", payType.name())
                .addValue("rate", rate)
                .addValue("active", active)
                .addValue("now", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("worker"));
    }

    @Override
    public SyncRecordDto updateWorker(
            UUID organizationId,
            UUID id,
            String name,
            String phone,
            String photoKey,
            String skill,
            PayType payType,
            BigDecimal rate,
            boolean active,
            Instant updatedAt
    ) {
        String sql = """
                UPDATE workers
                SET name = :name,
                    phone = :phone,
                    photo_key = :photoKey,
                    skill = :skill,
                    pay_type = :payType,
                    rate = :rate,
                    active = :active,
                    deleted_at = NULL,
                    updated_at = :updatedAt,
                    server_version = nextval('server_version_seq')
                WHERE id = :id AND organization_id = :orgId
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("name", name)
                .addValue("phone", phone, Types.VARCHAR)
                .addValue("photoKey", photoKey, Types.VARCHAR)
                .addValue("skill", skill, Types.VARCHAR)
                .addValue("payType", payType.name())
                .addValue("rate", rate)
                .addValue("active", active)
                .addValue("updatedAt", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("worker"));
    }

    @Override
    public SyncRecordDto insertWorkerSite(
            UUID organizationId,
            UUID id,
            UUID workerId,
            UUID siteId,
            LocalDate fromDate,
            LocalDate toDate,
            Instant updatedAt
    ) {
        String sql = """
                INSERT INTO worker_sites (
                    id, organization_id, worker_id, site_id, from_date, to_date,
                    created_at, updated_at, server_version
                ) VALUES (
                    :id, :orgId, :workerId, :siteId, :fromDate, :toDate,
                    :now, :now, nextval('server_version_seq')
                )
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("workerId", workerId)
                .addValue("siteId", siteId)
                .addValue("fromDate", Date.valueOf(fromDate))
                .addValue("toDate", toDate != null ? Date.valueOf(toDate) : null, Types.DATE)
                .addValue("now", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("worker_site"));
    }

    @Override
    public SyncRecordDto updateWorkerSite(
            UUID organizationId,
            UUID id,
            LocalDate fromDate,
            LocalDate toDate,
            Instant updatedAt
    ) {
        String sql = """
                UPDATE worker_sites
                SET from_date = :fromDate,
                    to_date = :toDate,
                    deleted_at = NULL,
                    updated_at = :updatedAt,
                    server_version = nextval('server_version_seq')
                WHERE id = :id AND organization_id = :orgId
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("fromDate", Date.valueOf(fromDate))
                .addValue("toDate", toDate != null ? Date.valueOf(toDate) : null, Types.DATE)
                .addValue("updatedAt", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("worker_site"));
    }

    @Override
    public SyncRecordDto insertAdvance(
            UUID organizationId,
            UUID id,
            UUID workerId,
            BigDecimal amount,
            LocalDate advanceDate,
            String note,
            BigDecimal recoveredAmount,
            UUID reversesId,
            Instant updatedAt
    ) {
        String sql = """
                INSERT INTO advances (
                    id, organization_id, worker_id, amount, advance_date, note, recovered_amount, reverses_id,
                    created_at, updated_at, server_version
                ) VALUES (
                    :id, :orgId, :workerId, :amount, :advanceDate, :note, :recoveredAmount, :reversesId,
                    :now, :now, nextval('server_version_seq')
                )
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("workerId", workerId)
                .addValue("amount", amount)
                .addValue("advanceDate", Date.valueOf(advanceDate))
                .addValue("note", note, Types.VARCHAR)
                .addValue("recoveredAmount", recoveredAmount)
                .addValue("reversesId", reversesId, Types.OTHER)
                .addValue("now", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("advance"));
    }

    @Override
    public boolean existsAdvanceReversal(UUID organizationId, UUID reversesId) {
        String sql = """
                SELECT EXISTS (
                    SELECT 1 FROM advances
                    WHERE organization_id = :orgId
                      AND reverses_id = :reversesId
                      AND deleted_at IS NULL
                )
                """;
        Boolean exists = jdbc.queryForObject(
                sql,
                new MapSqlParameterSource()
                        .addValue("orgId", organizationId)
                        .addValue("reversesId", reversesId),
                Boolean.class
        );
        return Boolean.TRUE.equals(exists);
    }

    @Override
    public SyncRecordDto insertPayment(
            UUID organizationId,
            UUID id,
            UUID workerId,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal gross,
            BigDecimal deductions,
            BigDecimal net,
            BigDecimal paidAmount,
            Instant paidOn,
            String mode,
            Instant updatedAt
    ) {
        String sql = """
                INSERT INTO payments (
                    id, organization_id, worker_id, period_start, period_end,
                    gross, deductions, net, paid_amount, paid_on, mode,
                    created_at, updated_at, server_version
                ) VALUES (
                    :id, :orgId, :workerId, :periodStart, :periodEnd,
                    :gross, :deductions, :net, :paidAmount, :paidOn, :mode,
                    :now, :now, nextval('server_version_seq')
                )
                RETURNING *
                """;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("orgId", organizationId)
                .addValue("workerId", workerId)
                .addValue("periodStart", Date.valueOf(periodStart))
                .addValue("periodEnd", Date.valueOf(periodEnd))
                .addValue("gross", gross)
                .addValue("deductions", deductions)
                .addValue("net", net)
                .addValue("paidAmount", paidAmount)
                .addValue("paidOn", toTimestamp(paidOn), Types.TIMESTAMP_WITH_TIMEZONE)
                .addValue("mode", mode, Types.VARCHAR)
                .addValue("now", Timestamp.from(updatedAt));
        return jdbc.queryForObject(sql, params, mapperFor("payment"));
    }

    @Override
    public Optional<SyncRecordDto> softDelete(UUID organizationId, String entity, UUID id, Instant deletedAt) {
        String table = tableFor(entity);
        if (table == null) {
            return Optional.empty();
        }
        String sql = """
                UPDATE %s
                SET deleted_at = :deletedAt,
                    updated_at = :deletedAt,
                    server_version = nextval('server_version_seq')
                WHERE id = :id AND organization_id = :orgId
                RETURNING *
                """.formatted(table);
        List<SyncRecordDto> rows = jdbc.query(
                sql,
                new MapSqlParameterSource()
                        .addValue("id", id)
                        .addValue("orgId", organizationId)
                        .addValue("deletedAt", Timestamp.from(deletedAt)),
                mapperFor(entity)
        );
        return rows.stream().findFirst();
    }

    @Override
    public SyncPullResponse pullChanges(UUID organizationId, long cursor, int limit) {
        int fetchLimit = limit + 1;
        List<SyncRecordDto> combined = new ArrayList<>();

        for (Map.Entry<String, String> entry : ENTITY_TABLES.entrySet()) {
            String entity = entry.getKey();
            String table = entry.getValue();
            String sql = """
                    SELECT * FROM %s
                    WHERE organization_id = :orgId
                      AND server_version > :cursor
                    ORDER BY server_version ASC
                    LIMIT :fetchLimit
                    """.formatted(table);
            List<SyncRecordDto> rows = jdbc.query(
                    sql,
                    new MapSqlParameterSource()
                            .addValue("orgId", organizationId)
                            .addValue("cursor", cursor)
                            .addValue("fetchLimit", fetchLimit),
                    mapperFor(entity)
            );
            combined.addAll(rows);
        }

        combined.sort(Comparator.comparingLong(SyncRecordDto::serverVersion));

        boolean hasMore = combined.size() > limit;
        List<SyncRecordDto> page = hasMore ? combined.subList(0, limit) : combined;
        long nextCursor = page.isEmpty() ? cursor : page.get(page.size() - 1).serverVersion();

        return new SyncPullResponse(List.copyOf(page), nextCursor, hasMore);
    }

    private String tableFor(String entity) {
        return ENTITY_TABLES.get(entity);
    }

    private RowMapper<SyncRecordDto> mapperFor(String entity) {
        return (rs, rowNum) -> mapRow(entity, rs);
    }

    private SyncRecordDto mapRow(String entity, ResultSet rs) throws SQLException {
        UUID id = rs.getObject("id", UUID.class);
        UUID orgId = rs.getObject("organization_id", UUID.class);
        long serverVersion = rs.getLong("server_version");
        Instant createdAt = toInstant(rs.getTimestamp("created_at"));
        Instant updatedAt = toInstant(rs.getTimestamp("updated_at"));
        Instant deletedAt = toInstant(rs.getTimestamp("deleted_at"));

        Map<String, Object> data = new LinkedHashMap<>();
        switch (entity) {
            case "site" -> {
                data.put("name", rs.getString("name"));
                data.put("address", rs.getString("address"));
                data.put("active", rs.getBoolean("active"));
            }
            case "worker" -> {
                data.put("name", rs.getString("name"));
                data.put("phone", rs.getString("phone"));
                data.put("photoKey", rs.getString("photo_key"));
                data.put("skill", rs.getString("skill"));
                data.put("payType", rs.getString("pay_type"));
                data.put("rate", rs.getBigDecimal("rate"));
                data.put("active", rs.getBoolean("active"));
            }
            case "worker_site" -> {
                data.put("workerId", rs.getObject("worker_id", UUID.class));
                data.put("siteId", rs.getObject("site_id", UUID.class));
                data.put("fromDate", toLocalDateString(rs.getDate("from_date")));
                data.put("toDate", toLocalDateString(rs.getDate("to_date")));
            }
            case "attendance" -> {
                data.put("workerId", rs.getObject("worker_id", UUID.class));
                data.put("siteId", rs.getObject("site_id", UUID.class));
                data.put("workDate", toLocalDateString(rs.getDate("work_date")));
                data.put("status", rs.getString("status"));
                data.put("inTime", toInstant(rs.getTimestamp("in_time")));
                data.put("outTime", toInstant(rs.getTimestamp("out_time")));
                data.put("otMinutes", rs.getInt("ot_minutes"));
                data.put("note", rs.getString("note"));
                data.put("markedBy", rs.getObject("marked_by", UUID.class));
            }
            case "advance" -> {
                data.put("workerId", rs.getObject("worker_id", UUID.class));
                data.put("amount", rs.getBigDecimal("amount"));
                data.put("advanceDate", toLocalDateString(rs.getDate("advance_date")));
                data.put("note", rs.getString("note"));
                data.put("recoveredAmount", rs.getBigDecimal("recovered_amount"));
                data.put("reversesId", rs.getObject("reverses_id", UUID.class));
            }
            case "payment" -> {
                data.put("workerId", rs.getObject("worker_id", UUID.class));
                data.put("periodStart", toLocalDateString(rs.getDate("period_start")));
                data.put("periodEnd", toLocalDateString(rs.getDate("period_end")));
                data.put("gross", rs.getBigDecimal("gross"));
                data.put("deductions", rs.getBigDecimal("deductions"));
                data.put("net", rs.getBigDecimal("net"));
                data.put("paidAmount", rs.getBigDecimal("paid_amount"));
                data.put("paidOn", toInstant(rs.getTimestamp("paid_on")));
                data.put("mode", rs.getString("mode"));
            }
            default -> throw new IllegalArgumentException("Unsupported entity: " + entity);
        }

        return new SyncRecordDto(entity, id, orgId, serverVersion, createdAt, updatedAt, deletedAt, data);
    }

    private static Timestamp toTimestamp(Instant instant) {
        return instant != null ? Timestamp.from(instant) : null;
    }

    private static Instant toInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }

    private static String toLocalDateString(Date date) {
        return date != null ? date.toLocalDate().toString() : null;
    }
}
