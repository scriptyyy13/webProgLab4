let lastErrorMsg = "";
let lastFormSoundTime = 0;

const audioCache = {};

// предзагрузка звуков в память
function preloadSounds() {
    const soundNames = ['1', '2', '3', 'ok', 'fail'];
    soundNames.forEach(name => {
        const audio = new Audio(`sounds/${name}.mp3`);
        audio.preload = 'auto';
        audio.load();
        audioCache[name] = audio;
    });
}

// проигрывание звука
function playSound(name) {
    const cached = audioCache[name];
    if (cached) {
        const audio = cached.cloneNode();
        audio.volume = 0.6;
        audio.play().catch(() => {});
    } else {
        const audio = new Audio(`sounds/${name}.mp3`);
        audio.volume = 0.6;
        audio.play().catch(() => {});
    }
}

// звук ошибки формы
function playFormErrorSound() {
    const now = Date.now();
    if (now - lastFormSoundTime < 300) return;
    lastFormSoundTime = now;

    const randomNum = Math.floor(Math.random() * 3) + 1;
    playSound(randomNum);
}

// показ/скрытие ошибки
function showServerError(msg) {
    const errBanner = document.getElementById("server-error-banner");
    if (!errBanner) return;

    if (msg) {
        if (errBanner.style.display === "none" || lastErrorMsg !== msg) {
            playSound('1');
            lastErrorMsg = msg;
        }
        errBanner.textContent = msg;
        errBanner.style.setProperty("display", "block", "important");
    } else {
        lastErrorMsg = "";
        errBanner.style.display = "none";
        errBanner.textContent = "";
    }
}

function labApp() {
    return {
        x: '0',
        y: '',
        selectedR: ['3'],
        xError: false,
        yError: false,
        rError: false,
        points: [],

        isLoading: false,
        pendingPoint: null,
        pulseAngle: 0,
        animFrameId: null,
        requestStartTime: 0,

        isServerOnline: false,
        serverStatusText: 'Проверка...',
        timeTo: '--',
        timeFrom: '--',
        totalPing: '--',
        lastJsonSnapshot: "",

        canvas: null,
        ctx: null,
        scale: 120,
        bgImage: new Image(),

        // максимальный выбранный радиус для масштаба графика
        getMaxR() {
            if (this.selectedR.length === 0) return null;
            return Math.max(...this.selectedR.map(Number));
        },

        init() {
            preloadSounds();

            this.canvas = document.getElementById("graph");
            this.ctx = this.canvas.getContext("2d");

            // забираем стартовые точки прямо из таблицы
            this.syncPointsFromTable();

            this.bgImage.src = "img/spring.jpeg";
            this.bgImage.onload = () => this.drawArea();
            this.bgImage.onerror = () => this.drawArea();

            this.drawArea();

            // обработка успешного ответа
            document.body.addEventListener('htmx:afterOnLoad', (evt) => {
                if (evt.detail.xhr && evt.detail.xhr.status >= 400) return;

                if (evt.detail.target && evt.detail.target.id === 'results-body') {
                    showServerError(null);

                    const resp = evt.detail.xhr ? evt.detail.xhr.responseText : "";
                    if (resp.includes("hit-true") || resp.includes("пробитие")) {
                        playSound('ok');
                    } else if (resp.includes("hit-false") || resp.includes("Промазал")) {
                        playSound('fail');
                    }

                    const elapsed = Date.now() - this.requestStartTime;
                    const remainingDelay = Math.max(0, 300 - elapsed);

                    setTimeout(() => {
                        this.isLoading = false;
                        this.pendingPoint = null;
                        this.syncPointsFromTable();
                        this.drawArea();
                    }, remainingDelay);
                }
            });

            // ошибка сети
            document.body.addEventListener('htmx:sendError', () => {
                this.isServerOnline = false;
                this.serverStatusText = 'Недоступен';
                this.isLoading = false;
                this.pendingPoint = null;
                this.drawArea();
                showServerError("Сервер недоступен. Ошибка отправки запроса.");
            });

            // ошибка от сервера (403 если нет роли USER, 400 и тд)
            document.body.addEventListener('htmx:responseError', (evt) => {
                this.isLoading = false;
                this.pendingPoint = null;
                this.drawArea();
                if (evt.detail.xhr.status === 403) {
                    showServerError("Доступ запрещен (403): нужна роль USER!");
                } else {
                    showServerError("Ошибка сервера: код " + evt.detail.xhr.status);
                }
            });

            this.pingServer();
            setInterval(() => this.pingServer(), 2000);
        },

        syncPointsFromTable() {
            const rows = document.querySelectorAll("#results-body tr");
            const list = [];
            rows.forEach(tr => {
                const tds = tr.querySelectorAll("td");
                if (tds.length >= 4) {
                    const x = parseFloat(tds[0].textContent.replace(',', '.'));
                    const y = parseFloat(tds[1].textContent.replace(',', '.'));
                    const ptR = parseFloat(tds[2].textContent.replace(',', '.'));
                    const hit = tds[3].classList.contains("hit-true") || tds[3].textContent.includes("пробитие");
                    if (!isNaN(x) && !isNaN(y) && !isNaN(ptR)) {
                        list.push({ x, y, r: ptR, hit });
                    }
                }
            });
            this.points = list;
        },

        // синхронизация точек сессии json-ом
        syncPoints() {
            if (this.isLoading || !this.isServerOnline) return;

            fetch('points', {
                method: 'GET',
                headers: { 'Accept': 'application/json' },
                cache: 'no-store'
            })
                .then(res => {
                    if (!res.ok) throw new Error("sync error");
                    return res.text();
                })
                .then(jsonText => {
                    if (this.lastJsonSnapshot === jsonText) return;
                    this.lastJsonSnapshot = jsonText;

                    const data = JSON.parse(jsonText);
                    this.points = data.map(pt => ({
                        x: pt.x, y: pt.y, r: pt.r, hit: pt.hit
                    }));

                    const tbody = document.getElementById("results-body");
                    if (tbody) {
                        tbody.innerHTML = data.map(pt => {
                            const rText = pt.r % 1 === 0 ? parseInt(pt.r) : pt.r;
                            return `
                                <tr>
                                    <td>${Number(pt.x).toFixed(2)}</td>
                                    <td>${Number(pt.y).toFixed(2)}</td>
                                    <td>${rText}</td>
                                    <td class="${pt.hit ? 'hit-true' : 'hit-false'}">${pt.hit ? 'Есть пробитие' : 'Промазал'}</td>
                                    <td>${pt.currentTime}</td>
                                    <td>${pt.executionTimeMicro}</td>
                                </tr>
                            `;
                        }).join("");
                    }

                    this.drawArea();
                })
                .catch(() => {});
        },

        toggleR(val, checked) {
            if (checked) {
                this.selectedR.push(val);
            } else {
                this.selectedR = this.selectedR.filter(item => item !== val);
            }
            this.rError = false;
            this.drawArea();
        },

        startPulseAnimation() {
            if (this.animFrameId) return;

            const animate = () => {
                if (!this.pendingPoint) {
                    cancelAnimationFrame(this.animFrameId);
                    this.animFrameId = null;
                    this.drawArea();
                    return;
                }
                this.pulseAngle += 0.08;
                this.drawArea();
                this.animFrameId = requestAnimationFrame(animate);
            };
            this.animFrameId = requestAnimationFrame(animate);
        },

        // валидация формы (X: radio, Y: (-3..5), R: checkbox)
        validateForm(e) {
            showServerError(null);

            if (!this.isServerOnline) {
                showServerError("Сервер недоступен. Отправка формы невозможна.");
                if (e) e.preventDefault();
                return false;
            }

            this.xError = false;
            this.yError = false;
            this.rError = false;

            let hasError = false;

            if (this.x === null || this.x === '') {
                this.xError = true;
                hasError = true;
            }

            const numY = parseFloat(this.y.replace(',', '.'));
            if (this.y.trim() === "" || isNaN(numY) || numY <= -3 || numY >= 5) {
                this.yError = true;
                hasError = true;
            }

            if (this.selectedR.length === 0) {
                this.rError = true;
                hasError = true;
            }

            if (hasError) {
                playFormErrorSound();
                if (e) e.preventDefault();
                return false;
            }

            this.isLoading = true;
            this.requestStartTime = Date.now();
            return true;
        },

        handleCanvasClick(e) {
            showServerError(null);

            if (!this.isServerOnline) {
                showServerError("Сервер недоступен. Проверка точки невозможна.");
                return;
            }

            const maxR = this.getMaxR();
            if (!maxR) {
                playFormErrorSound();
                showServerError("Невозможно определить координаты: сначала выберите хотя бы один радиус R!");
                return;
            }

            const rect = this.canvas.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const clickY = e.clientY - rect.top;

            const centerX = this.canvas.width / 2;
            const centerY = this.canvas.height / 2;

            const mathX = (((clickX - centerX) / this.scale) * maxR).toFixed(2);
            const mathY = (((centerY - clickY) / this.scale) * maxR).toFixed(2);

            this.isLoading = true;
            this.requestStartTime = Date.now();
            this.pendingPoint = { x: parseFloat(mathX), y: parseFloat(mathY) };
            this.startPulseAnimation();

            // отправляем сразу все выбранные радиусы
            htmx.ajax('POST', 'points', {
                values: { x: mathX, y: mathY, r: this.selectedR },
                target: '#results-body',
                swap: 'afterbegin'
            });
        },

        // отрисовка графика
        drawArea() {
            if (!this.ctx || !this.canvas) return;

            const ctx = this.ctx;
            const width = this.canvas.width;
            const height = this.canvas.height;
            const centerX = width / 2;
            const centerY = height / 2;
            const maxR = this.getMaxR();

            ctx.clearRect(0, 0, width, height);

            if (this.bgImage.complete && this.bgImage.naturalWidth !== 0) {
                ctx.save();
                ctx.globalAlpha = 0.2;
                ctx.drawImage(this.bgImage, 0, 0, width, height);
                ctx.restore();
            }

            // цвета для каждого R
            const pastelPalette = {
                '1':   { fill: 'rgba(255, 179, 186, 0.45)', stroke: '#e57373' }, // нежно-розовый
                '1.5': { fill: 'rgba(255, 223, 186, 0.45)', stroke: '#ffb74d' }, // персиковый
                '2':   { fill: 'rgba(186, 255, 201, 0.45)', stroke: '#81c784' }, // мятный
                '2.5': { fill: 'rgba(186, 225, 255, 0.45)', stroke: '#64b5f6' }, // небесно-голубой
                '3':   { fill: 'rgba(219, 186, 255, 0.45)', stroke: '#ba68c8' }  // лавандовый
            };

            if (maxR) {
                const sortedR = [...this.selectedR].sort((a, b) => Number(b) - Number(a));

                sortedR.forEach(rStr => {
                    const rVal = parseFloat(rStr);
                    const unit = (rVal / maxR) * this.scale;
                    const colors = pastelPalette[rStr] || { fill: 'rgba(113, 128, 150, 0.4)', stroke: '#4a5568' };

                    ctx.fillStyle = colors.fill;
                    ctx.strokeStyle = colors.stroke;
                    ctx.lineWidth = 1.5;

                    // 1 четверть: четверть круга радиуса R
                    ctx.beginPath();
                    ctx.moveTo(centerX, centerY);
                    ctx.arc(centerX, centerY, unit, -Math.PI / 2, 0, false);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();

                    // 3 четверть: треугольник (-R/2, 0) до (0, -R/2)
                    ctx.beginPath();
                    ctx.moveTo(centerX, centerY);
                    ctx.lineTo(centerX - unit / 2, centerY);
                    ctx.lineTo(centerX, centerY + unit / 2);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();

                    // 4 четверть: прямоугольник [0, R] x [-R/2, 0]
                    ctx.beginPath();
                    ctx.rect(centerX, centerY, unit, unit / 2);
                    ctx.fill();
                    ctx.stroke();
                });
            }

            // оси координат
            ctx.strokeStyle = "#2d3748";
            ctx.lineWidth = 1.5;
            ctx.fillStyle = "#2d3748";
            ctx.font = "11px Arial";

            // ось x
            ctx.beginPath();
            ctx.moveTo(10, centerY);
            ctx.lineTo(width - 10, centerY);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(width - 10, centerY);
            ctx.lineTo(width - 16, centerY - 4);
            ctx.lineTo(width - 16, centerY + 4);
            ctx.fill();

            // ось y
            ctx.beginPath();
            ctx.moveTo(centerX, height - 10);
            ctx.lineTo(centerX, 10);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(centerX, 10);
            ctx.lineTo(centerX - 4, 16);
            ctx.lineTo(centerX + 4, 16);
            ctx.fill();

            ctx.fillText("x", width - 12, centerY - 8);
            ctx.fillText("y", centerX + 8, 14);

            const rLabel = maxR ? maxR : "R";
            const rHalfLabel = maxR ? (maxR / 2) : "R/2";

            const labels = [
                { x: centerX + this.scale, y: centerY + 14, text: rLabel },
                { x: centerX + this.scale / 2, y: centerY + 14, text: rHalfLabel },
                { x: centerX - this.scale / 2, y: centerY + 14, text: "-" + rHalfLabel },
                { x: centerX - this.scale, y: centerY + 14, text: "-" + rLabel },

                { x: centerX + 8, y: centerY - this.scale + 4, text: rLabel },
                { x: centerX + 8, y: centerY - this.scale / 2 + 4, text: rHalfLabel },
                { x: centerX + 8, y: centerY + this.scale / 2 + 4, text: "-" + rHalfLabel },
                { x: centerX + 8, y: centerY + this.scale + 4, text: "-" + rLabel }
            ];

            ctx.strokeStyle = "#4a5568";
            ctx.lineWidth = 1;

            [centerX - this.scale, centerX - this.scale / 2, centerX + this.scale / 2, centerX + this.scale].forEach(xPx => {
                ctx.beginPath();
                ctx.moveTo(xPx, centerY - 3);
                ctx.lineTo(xPx, centerY + 3);
                ctx.stroke();
            });

            [centerY - this.scale, centerY - this.scale / 2, centerY + this.scale / 2, centerY + this.scale].forEach(yPx => {
                ctx.beginPath();
                ctx.moveTo(centerX - 3, yPx);
                ctx.lineTo(centerX + 3, yPx);
                ctx.stroke();
            });

            labels.forEach(l => ctx.fillText(l.text, l.x, l.y));

            if (maxR) {
                this.points.forEach(pt => {
                    const px = centerX + (pt.x / maxR) * this.scale;
                    const py = centerY - (pt.y / maxR) * this.scale;
                    const isSelectedR = this.selectedR.some(sr => Number(sr) === Number(pt.r));

                    ctx.beginPath();
                    ctx.arc(px, py, 4, 0, 2 * Math.PI);
                    if (isSelectedR) {
                        ctx.fillStyle = pt.hit ? "#2f855a" : "#e53e3e";
                    } else {
                        ctx.fillStyle = pt.hit ? "#1c4c34" : "#6a1120";
                    }
                    ctx.fill();
                    ctx.strokeStyle = "#ffffff";
                    ctx.lineWidth = 1;
                    ctx.stroke();
                });

                if (this.pendingPoint) {
                    const px = centerX + (this.pendingPoint.x / maxR) * this.scale;
                    const py = centerY - (this.pendingPoint.y / maxR) * this.scale;

                    const baseRadius = 4;
                    const pulseOffset = Math.sin(this.pulseAngle) * 2;
                    const dynamicRadius = Math.max(2, baseRadius + pulseOffset);
                    const haloAlpha = 0.3 + Math.sin(this.pulseAngle) * 0.2;

                    ctx.beginPath();
                    ctx.arc(px, py, dynamicRadius + 4, 0, 2 * Math.PI);
                    ctx.fillStyle = `rgba(128, 90, 213, ${Math.max(0.1, haloAlpha)})`;
                    ctx.fill();

                    ctx.beginPath();
                    ctx.arc(px, py, dynamicRadius, 0, 2 * Math.PI);
                    ctx.fillStyle = "#805ad5";
                    ctx.fill();
                    ctx.strokeStyle = "#ffffff";
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
            }
        },

        pingServer() {
            const sendTime = Date.now();
            fetch('ping', { method: 'HEAD', cache: 'no-store' })
                .then(res => {
                    if (!res.ok) throw new Error("offline");
                    const receiveTime = Date.now();
                    const rtt = receiveTime - sendTime;

                    this.isServerOnline = true;
                    this.serverStatusText = 'Доступен';
                    if (lastErrorMsg.toLowerCase().includes("недоступен") || lastErrorMsg.includes("разорвано")) {
                        showServerError(null);
                    }

                    this.timeTo = Math.max(0, (rtt / 2)).toFixed(1);
                    this.timeFrom = Math.max(0, (rtt / 2)).toFixed(1);
                    this.totalPing = rtt.toFixed(1);

                    this.syncPoints();
                })
                .catch(() => {
                    this.isServerOnline = false;
                    this.serverStatusText = 'Недоступен';
                    showServerError("Сервер недоступен (соединение разорвано)");
                    this.timeTo = '--';
                    this.timeFrom = '--';
                    this.totalPing = '--';
                });
        }
    };
}