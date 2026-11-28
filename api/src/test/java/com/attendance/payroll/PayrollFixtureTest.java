package com.attendance.payroll;

import com.attendance.payroll.dto.PayrollInput;
import com.attendance.payroll.dto.PayrollResult;
import com.attendance.payroll.service.PayrollCalculationService;
import com.attendance.payroll.serviceimpl.PayrollCalculationServiceImpl;
import com.attendance.worker.entity.PayType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies Java payroll calculation against {@code shared/fixtures/payroll.json}.
 */
class PayrollFixtureTest {

    private final PayrollCalculationService service = new PayrollCalculationServiceImpl();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @TestFactory
    List<DynamicTest> sharedFixturesMatchExpectedOutputs() throws IOException {
        Path fixturePath = resolveFixturePath();
        JsonNode root = objectMapper.readTree(fixturePath.toFile());
        JsonNode cases = root.get("cases");
        assertThat(cases).isNotNull();
        assertThat(cases.isArray()).isTrue();
        assertThat(cases.size()).isGreaterThanOrEqualTo(3);

        List<DynamicTest> tests = new ArrayList<>();
        for (JsonNode testCase : cases) {
            String id = testCase.get("id").asText();
            String description = testCase.get("description").asText();
            tests.add(DynamicTest.dynamicTest(id + ": " + description, () -> assertCase(testCase)));
        }
        return tests;
    }

    private void assertCase(JsonNode testCase) {
        JsonNode inputs = testCase.get("inputs");
        JsonNode expected = testCase.get("expected");

        PayrollInput input = new PayrollInput(
                PayType.valueOf(inputs.get("payType").asText()),
                decimalField(inputs, "dailyWage"),
                inputs.get("standardHours").asInt(),
                decimalField(inputs, "otMultiplier"),
                inputs.get("presentDays").asInt(),
                inputs.get("halfDays").asInt(),
                inputs.get("absentDays").asInt(),
                inputs.get("leaveDays").asInt(),
                inputs.hasNonNull("workedMinutes") ? inputs.get("workedMinutes").asInt() : null,
                inputs.hasNonNull("otStepMinutes") ? inputs.get("otStepMinutes").asInt() : null,
                inputs.hasNonNull("otHours") ? decimalField(inputs, "otHours") : null,
                decimalField(inputs, "advancesRecovered"),
                inputs.hasNonNull("calendarDaysInMonth") ? inputs.get("calendarDaysInMonth").asInt() : null
        );

        PayrollResult result = service.calculate(input);

        if (inputs.hasNonNull("rawOtMinutes")) {
            assertThat(result.rawOtMinutes()).isEqualTo(inputs.get("rawOtMinutes").asInt());
        }
        if (inputs.hasNonNull("roundedOtMinutes")) {
            assertThat(result.roundedOtMinutes()).isEqualTo(inputs.get("roundedOtMinutes").asInt());
        }

        assertThat(result.hourlyRate()).isEqualByComparingTo(decimalField(expected, "hourlyRate"));
        assertThat(result.dayPay()).isEqualByComparingTo(decimalField(expected, "dayPay"));
        assertThat(result.halfDayPay()).isEqualByComparingTo(decimalField(expected, "halfDayPay"));
        assertThat(result.otHours()).isEqualByComparingTo(decimalField(expected, "otHours"));
        assertThat(result.otPay()).isEqualByComparingTo(decimalField(expected, "otPay"));
        assertThat(result.gross()).isEqualByComparingTo(decimalField(expected, "gross"));
        assertThat(result.advancesRecovered()).isEqualByComparingTo(decimalField(expected, "advancesRecovered"));
        assertThat(result.net()).isEqualByComparingTo(decimalField(expected, "net"));
    }

    private static BigDecimal decimalField(JsonNode node, String fieldName) {
        JsonNode field = node.get(fieldName);
        if (field == null || field.isNull()) {
            return null;
        }
        return new BigDecimal(field.asText());
    }

    private static Path resolveFixturePath() {
        List<Path> candidates = List.of(
                Path.of("..", "shared", "fixtures", "payroll.json"),
                Path.of("shared", "fixtures", "payroll.json")
        );
        return candidates.stream()
                .filter(Files::exists)
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Could not locate shared/fixtures/payroll.json"));
    }
}
