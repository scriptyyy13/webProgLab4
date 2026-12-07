package webprog.scriptyyy

import java.io.Serializable
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.atomic.AtomicLong

data class PointResult(
    val x: Double,
    val y: Double,
    val r: Double,
    val hit: Boolean,
    val currentTime: String = ZonedDateTime.now(ZoneId.of("Europe/Moscow"))
        .format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm:ss")),
    val executionTimeMicro: Long
) : Serializable


object AreaChecker {
    fun check(x: Double, y: Double, r: Double): Boolean {
        // 1 четверть: четверть круга радиуса R
        if (x >= 0 && y >= 0) {
            return (x * x + y * y) <= (r * r)
        }
        // 3 четверть: треугольник (-R/2, 0) до (0, -R/2)
        if (x <= 0 && y <= 0) {
            return y >= (-x - r / 2.0)
        }
        // 4 четверть: прямоугольник [0, R] x [-R/2, 0]
        if (x >= 0 && y <= 0) {
            return x <= r && y >= -r / 2.0
        }
        return false
    }
}

// глобальная статистика
class StatsService {
    val totalPoints = AtomicLong(0)
    val totalHits = AtomicLong(0)
    val totalMisses = AtomicLong(0)
    val clearVersion = AtomicLong(0)

    @Volatile
    var lastClearDate: String = "еще не очищалось"

    fun record(hit: Boolean) {
        totalPoints.incrementAndGet()
        if (hit) {
            totalHits.incrementAndGet()
        } else {
            totalMisses.incrementAndGet()
        }
    }

    fun clearAll() {
        totalPoints.set(0)
        totalHits.set(0)
        totalMisses.set(0)
        clearVersion.incrementAndGet()
        lastClearDate = ZonedDateTime.now(ZoneId.of("Europe/Moscow"))
            .format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm:ss"))
    }
}