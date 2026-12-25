package com.attendance.security;

import com.attendance.auth.controller.AuthController;
import com.attendance.auth.security.JwtAuthenticationFilter;
import com.attendance.auth.security.SecurityConfig;
import com.attendance.common.security.RateLimitFilter;
import com.attendance.common.security.RateLimitService;
import com.attendance.common.security.SecurityProperties;
import com.attendance.tenant.TenantContext;
import com.attendance.user.entity.Role;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SecurityHardeningTest {

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void rateLimitFilterEnforcesAuthAndSyncQuotasAndReturnsProblemJson() throws Exception {
        SecurityProperties props = new SecurityProperties();
        props.setRateLimitEnabled(true);
        props.setAuthRateLimitCapacity(2);
        props.setAuthRateLimitRefillMinutes(1);
        props.setSyncRateLimitCapacity(2);
        props.setSyncRateLimitRefillMinutes(1);

        RateLimitService rateLimitService = new RateLimitService(props);
        RateLimitFilter filter = new RateLimitFilter(props, rateLimitService);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new DummyEndpointsController())
                .addFilters(filter)
                .build();

        // Auth endpoint allows 2 requests per IP then returns 429 with Retry-After
        mvc.perform(post("/api/v1/auth/google").with(req -> {
                    req.setRemoteAddr("203.0.113.10");
                    return req;
                }))
                .andExpect(status().isOk());

        mvc.perform(post("/api/v1/auth/google").with(req -> {
                    req.setRemoteAddr("203.0.113.10");
                    return req;
                }))
                .andExpect(status().isOk());

        mvc.perform(post("/api/v1/auth/google").with(req -> {
                    req.setRemoteAddr("203.0.113.10");
                    return req;
                }))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.title").value("Too Many Requests"));

        // Different IP gets its own auth bucket
        mvc.perform(post("/api/v1/auth/google").with(req -> {
                    req.setRemoteAddr("203.0.113.11");
                    return req;
                }))
                .andExpect(status().isOk());

        // Sync endpoint buckets by tenant
        UUID tenantA = UUID.randomUUID();
        TenantContext.setTenantId(tenantA);
        mvc.perform(get("/api/v1/sync/pull")).andExpect(status().isOk());
        mvc.perform(get("/api/v1/sync/pull")).andExpect(status().isOk());
        mvc.perform(get("/api/v1/sync/pull"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));

        // Non-rate-limited endpoint is unaffected
        mvc.perform(get("/api/v1/sites")).andExpect(status().isOk());
    }

    @Test
    void corsConfigurationAllowsConfiguredOriginsAndDropsWildcards() {
        SecurityProperties props = new SecurityProperties();
        props.setCorsAllowedOrigins(List.of("https://app.example.com", "*", "  ", "https://staging.example.com"));

        SecurityConfig config = new SecurityConfig(
                new JwtAuthenticationFilter(null),
                props,
                new RateLimitService(props),
                new ObjectMapper(),
                false
        );

        CorsConfigurationSource source = config.corsConfigurationSource();
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/sites");
        CorsConfiguration cors = source.getCorsConfiguration(request);

        assertThat(cors).isNotNull();
        assertThat(cors.getAllowedOrigins()).containsExactly("https://app.example.com", "https://staging.example.com");
        assertThat(cors.getAllowCredentials()).isTrue();
        assertThat(cors.getAllowedMethods()).contains("GET", "POST", "PUT", "DELETE", "OPTIONS");
        assertThat(cors.getAllowedHeaders()).contains("Authorization", "Content-Type");
    }

    @Test
    void devLoginIsRejectedWhenDisabled() {
        AuthController controller = new AuthController(null, null, true, false);
        assertThatThrownBy(() -> controller.devLogin(Role.OWNER))
                .isInstanceOf(AccessDeniedException.class);
    }

    @RestController
    static class DummyEndpointsController {
        @PostMapping("/api/v1/auth/google")
        String auth() {
            return "ok";
        }

        @GetMapping("/api/v1/sync/pull")
        String sync() {
            return "ok";
        }

        @GetMapping("/api/v1/sites")
        String sites() {
            return "ok";
        }
    }
}
