import org.apache.tools.ant.taskdefs.condition.Os

plugins {
    kotlin("jvm") version "1.9.22"
    kotlin("plugin.spring") version "1.9.22"
    war
}

repositories {
    mavenCentral()
}

dependencies {
    implementation(kotlin("stdlib"))

    val springVersion = "6.1.3"
    val springSecurityVersion = "6.2.1"
    val thymeleafVersion = "3.1.2.RELEASE"
    val jacksonVersion = "2.16.1"

    // spring web mvc
    implementation("org.springframework:spring-webmvc:$springVersion")

    // spring security + oauth2 для keycloak
    implementation("org.springframework.security:spring-security-web:$springSecurityVersion")
    implementation("org.springframework.security:spring-security-config:$springSecurityVersion")
    implementation("org.springframework.security:spring-security-oauth2-client:$springSecurityVersion")
    implementation("org.springframework.security:spring-security-oauth2-jose:$springSecurityVersion")

    // thymeleaf + теги безопасности
    implementation("org.thymeleaf:thymeleaf-spring6:$thymeleafVersion")
    implementation("org.thymeleaf.extras:thymeleaf-extras-springsecurity6:$thymeleafVersion")

    // для автоматической сериализации
    implementation("com.fasterxml.jackson.core:jackson-databind:$jacksonVersion")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin:$jacksonVersion")

    compileOnly("jakarta.servlet:jakarta.servlet-api:6.0.0")
}

tasks.war {
    archiveFileName.set("ROOT.war")
    from("src/main/webapp")
}

kotlin {
    jvmToolchain(17)
}

// сборка докер-образа
tasks.register<Exec>("dockerBuild") {
    group = "docker"
    description = "собирает war и докер-образ приложения"
    dependsOn("war")
    commandLine("docker", "build", "-t", "weblab4:latest", ".")
}

// запуск всего стека (wildfly + keycloak)
tasks.register<Exec>("dockerUp") {
    group = "docker"
    description = "поднимает приложение и keycloak через docker compose"
    if (Os.isFamily(Os.FAMILY_WINDOWS)) {
        commandLine("cmd", "/c", "docker", "compose", "up", "--build", "-d")
    } else {
        commandLine("docker", "compose", "up", "--build", "-d")
    }
}

// остановка контейнеров
tasks.register<Exec>("dockerDown") {
    group = "docker"
    description = "останавливает и удаляет контейнеры"
    if (Os.isFamily(Os.FAMILY_WINDOWS)) {
        commandLine("cmd", "/c", "docker", "compose", "down")
    } else {
        commandLine("docker", "compose", "down")
    }
}