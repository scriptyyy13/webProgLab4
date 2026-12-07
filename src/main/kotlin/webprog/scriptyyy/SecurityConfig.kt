package webprog.scriptyyy

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
import org.springframework.security.core.GrantedAuthority
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.authority.mapping.GrantedAuthoritiesMapper
import org.springframework.security.oauth2.client.registration.ClientRegistration
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.oidc.user.OidcUserAuthority
import org.springframework.security.oauth2.core.user.OAuth2UserAuthority
import org.springframework.security.web.SecurityFilterChain

@Configuration
@EnableWebSecurity
class SecurityConfig {
    private val publicUrl = System.getenv("KEYCLOAK_PUBLIC_URL") ?: "http://localhost:8180"
    private val internalUrl = System.getenv("KEYCLOAK_INTERNAL_URL") ?: "http://localhost:8180"

    // основные правила фильтра
    @Bean
    fun securityFilterChain(http: HttpSecurity): SecurityFilterChain {
        http
            .csrf { it.disable() }
            .authorizeHttpRequests { auth ->
                auth
                    .requestMatchers("/css/**", "/js/**", "/img/**", "/sounds/**", "/login/**", "/oauth2/**")
                    .permitAll()
                    // только юзер может кидать точки
                    .requestMatchers(HttpMethod.POST, "/points").hasRole("USER")
                    // только админ может все удалять
                    .requestMatchers(HttpMethod.DELETE, "/stats").hasRole("ADMIN")
                    .anyRequest().authenticated()
            }
            .oauth2Login { oauth2 ->
                oauth2.userInfoEndpoint { userInfo ->
                    userInfo.userAuthoritiesMapper(keycloakAuthoritiesMapper())
                }
            }
            .logout { logout ->
                logout
                    .logoutUrl("/logout")
                    .logoutSuccessUrl("$publicUrl/realms/weblab/protocol/openid-connect/logout?client_id=weblab-client&post_logout_redirect_uri=http://localhost:8080/")
            }

        return http.build()
    }

    // настройка клиента keycloak
    @Bean
    fun clientRegistrationRepository(): ClientRegistrationRepository {
        val registration = ClientRegistration.withRegistrationId("keycloak")
            .clientId("weblab-client")
            .clientSecret("weblab-secret")
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
            .scope("openid", "profile", "email")
            .authorizationUri("$publicUrl/realms/weblab/protocol/openid-connect/auth")
            .tokenUri("$internalUrl/realms/weblab/protocol/openid-connect/token")
            .userInfoUri("$internalUrl/realms/weblab/protocol/openid-connect/userinfo")
            .jwkSetUri("$internalUrl/realms/weblab/protocol/openid-connect/certs")
            .userNameAttributeName("preferred_username")
            .clientName("Keycloak")
            .build()

        return InMemoryClientRegistrationRepository(registration)
    }

    // достаем роли из токена и добавляем префикс ROLE_
    @Bean
    fun keycloakAuthoritiesMapper(): GrantedAuthoritiesMapper {
        return GrantedAuthoritiesMapper { authorities ->
            val mapped = HashSet<GrantedAuthority>(authorities)

            authorities.forEach { authority ->
                var roles: Any? = null
                if (authority is OidcUserAuthority) {
                    val realmAccess = authority.idToken.getClaimAsMap("realm_access")
                        ?: authority.userInfo?.getClaimAsMap("realm_access")
                    roles = realmAccess?.get("roles")
                } else if (authority is OAuth2UserAuthority) {
                    val realmAccess = authority.attributes["realm_access"] as? Map<*, *>
                    roles = realmAccess?.get("roles")
                }

                if (roles is Collection<*>) {
                    roles.forEach { role ->
                        if (role is String) {
                            mapped.add(SimpleGrantedAuthority("ROLE_${role.uppercase()}"))
                        }
                    }
                }
            }
            mapped
        }
    }
}