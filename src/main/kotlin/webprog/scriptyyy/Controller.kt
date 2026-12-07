package webprog.scriptyyy

import jakarta.servlet.http.HttpServletResponse
import jakarta.servlet.http.HttpSession
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.Authentication
import org.springframework.stereotype.Controller as SpringController
import org.springframework.ui.Model
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestMethod
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseBody
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList

@SpringController
class Controller(private val statsService: StatsService) {

    // достаем список точек из http-сессии
    @Suppress("UNCHECKED_CAST")
    private fun getSessionResults(session: HttpSession): CopyOnWriteArrayList<PointResult> {
        val currentClearVersion = statsService.clearVersion.get()
        val sessionVersion = session.getAttribute("clearVersion") as? Long

        if (sessionVersion == null || sessionVersion != currentClearVersion) {
            val freshList = CopyOnWriteArrayList<PointResult>()
            session.setAttribute("results", freshList)
            session.setAttribute("clearVersion", currentClearVersion)
            return freshList
        }

        var list = session.getAttribute("results") as? CopyOnWriteArrayList<PointResult>
        if (list == null) {
            list = CopyOnWriteArrayList()
            session.setAttribute("results", list)
        }
        return list
    }

    // общая статистика
    @GetMapping( "/stats")
    fun statsPage(model: Model, auth: Authentication?): String {
        model.addAttribute("totalPoints", statsService.totalPoints.get())
        model.addAttribute("totalHits", statsService.totalHits.get())
        model.addAttribute("totalMisses", statsService.totalMisses.get())
        model.addAttribute("lastClearDate", statsService.lastClearDate)
        model.addAttribute("username", auth?.name ?: "гость")
        return "stats"
    }

    // график, форма и таблица из сессии
    @GetMapping("/")
    fun mainPage(session: HttpSession, model: Model, auth: Authentication?): String {
        val results = getSessionResults(session)
        model.addAttribute("results", results)
        model.addAttribute("username", auth?.name ?: "гость")
        return "main"
    }

    // добавление точек
    @PostMapping("/points", produces = ["text/html;charset=UTF-8"])
    @ResponseBody
    fun addPoints(
        @RequestParam("x", required = false) xStr: String?,
        @RequestParam("y", required = false) yStr: String?,
        @RequestParam("r", required = false) rValuesStr: List<String>?,
        session: HttpSession,
        resp: HttpServletResponse
    ): ResponseEntity<String> {
        val startTime = System.nanoTime()

        val x = xStr?.replace(',', '.')?.toDoubleOrNull()
        val y = yStr?.replace(',', '.')?.toDoubleOrNull()
        val rValues = rValuesStr?.mapNotNull { it.replace(',', '.').toDoubleOrNull() }

        if (x == null || y == null || rValues.isNullOrEmpty() || x !in -2.0..2.0 || y <= -3.0 || y >= 5.0 || rValues.any { it !in 1.0..3.0 }) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("некорректные параметры")
        }

        val sessionResults = getSessionResults(session)
        val htmlRows = StringBuilder()

        for (r in rValues) {
            val hit = AreaChecker.check(x, y, r)
            val execTime = (System.nanoTime() - startTime) / 1000
            val res = PointResult(x, y, r, hit, executionTimeMicro = execTime)

            sessionResults.add(0, res)
            statsService.record(hit)

            val hitClass = if (res.hit) "hit-true" else "hit-false"
            val hitText = if (res.hit) "Есть пробитие" else "Промазал"
            val rFormatted = if (res.r % 1.0 == 0.0) res.r.toInt().toString() else res.r.toString()

            htmlRows.append(
                """
                <tr>
                    <td>${String.format(Locale.US, "%.2f", res.x)}</td>
                    <td>${String.format(Locale.US, "%.2f", res.y)}</td>
                    <td>$rFormatted</td>
                    <td class="$hitClass">$hitText</td>
                    <td>${res.currentTime}</td>
                    <td>${res.executionTimeMicro}</td>
                </tr>
            """.trimIndent()
            )
        }

        return ResponseEntity.ok(htmlRows.toString())
    }

    // json со списком точек сессии
    @GetMapping("/points", produces = ["application/json"])
    @ResponseBody
    fun getPointsJson(session: HttpSession): List<PointResult> {
        return getSessionResults(session)
    }

    // очистка системы
    @DeleteMapping("/stats")
    @ResponseBody
    fun clearAllStats(session: HttpSession): Map<String, Any> {
        statsService.clearAll()
        session.removeAttribute("results")
        return mapOf(
            "totalPoints" to statsService.totalPoints.get(),
            "totalHits" to statsService.totalHits.get(),
            "totalMisses" to statsService.totalMisses.get(),
            "lastClearDate" to statsService.lastClearDate
        )
    }

    // пинг
    @RequestMapping("/ping", method = [RequestMethod.HEAD])
    fun ping(resp: HttpServletResponse) {
        resp.status = HttpServletResponse.SC_OK
    }
}