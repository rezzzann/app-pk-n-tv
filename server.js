
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = 3000;
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'tournament-state.json');

const defaultLevels = [
    { smallBlind: 50, bigBlind: 100, duration: 600 },
    { smallBlind: 50, bigBlind: 150, duration: 600 },
    { smallBlind: 100, bigBlind: 200, duration: 600 },
    { smallBlind: 100, bigBlind: 300, duration: 600 },
    { type: 'break', title: 'Перерыв', duration: 600 },
    { smallBlind: 200, bigBlind: 400, duration: 600 },
    { smallBlind: 200, bigBlind: 500, duration: 600 },
    { smallBlind: 300, bigBlind: 600, duration: 600 },
    { smallBlind: 300, bigBlind: 800, duration: 600 },
    { type: 'break', title: 'Перерыв', duration: 600 },
    { smallBlind: 500, bigBlind: 1000, duration: 600 },
    { smallBlind: 1000, bigBlind: 2000, duration: 600 },
    { smallBlind: 2000, bigBlind: 4000, duration: 600 },
    { smallBlind: 4000, bigBlind: 8000, duration: 600 },
    { type: 'break', title: 'Перерыв', duration: 600 },
    { smallBlind: 6000, bigBlind: 12000, duration: 600 },
    { smallBlind: 8000, bigBlind: 16000, duration: 600 },
    { smallBlind: 10000, bigBlind: 20000, duration: 600 }
];

function createDefaultState() {
    return {
        tournamentName: 'Pokereza Tournament',
        players: [],
        levels: defaultLevels.map((level, index) => ({     ...level,     id: `default-level-${index + 1}` })),
        currentLevel: 0,
        timer: 600,
        timerRunning: false,
        achievements: []
    };
}

function safeDuration(level) {
    const duration = Number(level?.duration);

    return Number.isFinite(duration) && duration > 0
        ? Math.floor(duration)
        : 600;
}

function normalizeState(candidate) {
    const defaults = createDefaultState();
    const source = candidate && typeof candidate === 'object'
        ? candidate
        : {};

   
const levels = Array.isArray(source.levels) && source.levels.length
    ? source.levels
        .filter(level => level && typeof level === 'object')
        .map((level, index) => {
            const id = String(
                level.id || `level-${Date.now()}-${index}`
            );

            const duration = Math.max(
                1,
                Math.floor(Number(level.duration) || 600)
            );

            if (
                level.type === 'break' ||
                level.type === 'technical-break'
            ) {
                return {
                    id,
                    type: level.type,
                    title: String(
                        level.title ||
                        (level.type === 'technical-break'
                            ? 'Технический перерыв'
                            : 'Перерыв')
                    ),
                    duration
                };
            }

            return {
                id,
                smallBlind: Math.max(
                    0,
                    Math.floor(Number(level.smallBlind) || 0)
                ),
                bigBlind: Math.max(
                    0,
                    Math.floor(Number(level.bigBlind) || 0)
                ),
                duration
            };
        })
    : defaults.levels;


    const currentLevel = Math.max(
        0,
        Math.min(
            Math.floor(Number(source.currentLevel) || 0),
            levels.length - 1
        )
    );

    return {
        tournamentName:
            typeof source.tournamentName === 'string' &&
            source.tournamentName.trim()
                ? source.tournamentName.trim()
                : defaults.tournamentName,

        players: Array.isArray(source.players)
            ? source.players
            : defaults.players,

        levels,
        currentLevel,

        timer: Math.max(
            0,
            Math.floor(Number(source.timer) || 0)
        ),

        // После перезапуска сервер всегда восстанавливает паузу.
        timerRunning: false,

        achievements: Array.isArray(source.achievements)
            ? source.achievements
            : defaults.achievements
    };
}

function loadState() {
    try {
        if (!fs.existsSync(STATE_FILE)) {
            return createDefaultState();
        }

        const saved = JSON.parse(
            fs.readFileSync(STATE_FILE, 'utf8')
        );

        const restored = normalizeState(saved);

        console.log('Сохранённое состояние турнира загружено.');

        return restored;
    } catch (error) {
        console.error(
            'Не удалось прочитать сохранение турнира:',
            error.message
        );

        return createDefaultState();
    }
}

let tournamentState = loadState();

// Внутренний момент окончания текущего уровня.
// Не сохраняется: после перезапуска сервер восстанавливает паузу.
let timerEndsAt = null;
let timerInterval = null;

function getRemainingTime() {
    if (!tournamentState.timerRunning || timerEndsAt === null) {
        return tournamentState.timer;
    }

    return Math.max(
        0,
        Math.ceil((timerEndsAt - Date.now()) / 1000)
    );
}

function saveState() {
    try {
        fs.mkdirSync(DATA_DIR, { recursive: true });

        // Сохраняем актуальное оставшееся время.
        tournamentState.timer = getRemainingTime();

        const tempFile = `${STATE_FILE}.tmp`;

        fs.writeFileSync(
            tempFile,
            JSON.stringify(tournamentState, null, 2),
            'utf8'
        );

        fs.renameSync(tempFile, STATE_FILE);
    } catch (error) {
        console.error(
            'Ошибка сохранения состояния турнира:',
            error.message
        );
    }
}

function broadcastState() {
    tournamentState.timer = getRemainingTime();

    io.emit('state-update', tournamentState);
}

function stopTimer() {
    tournamentState.timer = getRemainingTime();
    tournamentState.timerRunning = false;
    timerEndsAt = null;
}

function startTimer() {
    if (!tournamentState.levels.length) return;

    if (tournamentState.timer <= 0) {
        tournamentState.timer = safeDuration(
            tournamentState.levels[tournamentState.currentLevel]
        );
    }

    if (tournamentState.timerRunning) return;

    tournamentState.timerRunning = true;
    timerEndsAt = Date.now() + tournamentState.timer * 1000;

    saveState();
    broadcastState();
}

function pauseTimer() {
    if (!tournamentState.timerRunning) return;

    stopTimer();

    saveState();
    broadcastState();
}

function resetTimer() {
    stopTimer();

    tournamentState.timer = safeDuration(
        tournamentState.levels[tournamentState.currentLevel]
    );

    saveState();
    broadcastState();
}

function goToLevel(index) {
    if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= tournamentState.levels.length
    ) {
        return;
    }

    stopTimer();

    tournamentState.currentLevel = index;
    tournamentState.timer = safeDuration(
        tournamentState.levels[index]
    );

    saveState();
    broadcastState();
}

function advanceLevel() {
    stopTimer();

    if (
        tournamentState.currentLevel <
        tournamentState.levels.length - 1
    ) {
        tournamentState.currentLevel++;

        tournamentState.timer = safeDuration(
            tournamentState.levels[tournamentState.currentLevel]
        );

        // Следующий уровень автоматически запускается.
        startTimer();
        return;
    }

    tournamentState.timer = 0;
    tournamentState.timerRunning = false;

    saveState();
    broadcastState();
}


let lastTimerBroadcast = 0;

function processTimer() {
    if (!tournamentState.timerRunning || timerEndsAt === null) {
        return;
    }

    const remaining = getRemainingTime();

    if (remaining <= 0) {
        tournamentState.timer = 0;
        stopTimer();
        saveState();
        advanceLevel();
        return;
    }

    tournamentState.timer = remaining;

    // Рассылаем состояние не чаще одного раза в секунду.
    const now = Date.now();

    if (now - lastTimerBroadcast >= 1000) {
        lastTimerBroadcast = now;
        broadcastState();
    }
}

// Проверяем окончание уровня 4 раза в секунду,
// но состояние устройств обновляем только раз в секунду.
timerInterval = setInterval(processTimer, 250);
app.use((req, res, next) => {
    console.log(
        '[HTTP REQUEST]',
        req.method,
        req.url,
        'IP:',
        req.ip,
        'LOCAL:',
        req.socket.localAddress
    );

    res.on('finish', () => {
        console.log('[HTTP RESPONSE]', req.method, req.url, res.statusCode);
    });

    next();
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
    res.redirect('/display');
});

app.get('/display', (req, res) => {
    res.sendFile(
        path.join(__dirname, 'public', 'display.html')
    );
});

app.get('/remote', (req, res) => {
    res.sendFile(
        path.join(__dirname, 'public', 'remote.html')
    );
});

io.on('connection', socket => {
    console.log('Устройство подключилось:', socket.id);

    // Новое устройство сразу получает актуальное состояние.
    socket.emit('state-update', {
        ...tournamentState,
        timer: getRemainingTime()
    });

    // Обновление данных турнира.
    // Время и состояние таймера клиент изменять больше не может.
    socket.on('state-update', newState => {
        if (!newState || typeof newState !== 'object') {
            return;
        }

       
const oldLevelIndex = tournamentState.currentLevel;
const oldLevels = tournamentState.levels;
const oldRemaining = getRemainingTime();
const wasRunning = tournamentState.timerRunning;

const oldCurrentLevel = oldLevels[oldLevelIndex];
const oldCurrentId = oldCurrentLevel?.id;
const oldDuration = safeDuration(oldCurrentLevel);

const updated = normalizeState({
    ...tournamentState,
    ...newState,

    // Источник времени — только сервер.
    timer: oldRemaining,
    timerRunning: wasRunning
});

// Сохраняем текущий элемент по ID, а не по его позиции.
const preservedIndex = updated.levels.findIndex(
    level => level.id === oldCurrentId
);

const currentLevelRemoved = preservedIndex === -1;

if (!currentLevelRemoved) {
    updated.currentLevel = preservedIndex;
}

const newLevelIndex = updated.currentLevel;
const newCurrentLevel = updated.levels[newLevelIndex];

const levelChanged = currentLevelRemoved;

const scheduleChanged =
    JSON.stringify(oldLevels) !== JSON.stringify(updated.levels);


        tournamentState = updated;

        
if (levelChanged) {
    // Текущий элемент удалён — останавливаем таймер
    // и выбираем ближайший доступный элемент.
    stopTimer();

    tournamentState.currentLevel = Math.min(
        oldLevelIndex,
        tournamentState.levels.length - 1
    );

    tournamentState.timer = safeDuration(
        tournamentState.levels[tournamentState.currentLevel]
    );
} else if (scheduleChanged) {

            // При изменении длительности сохраняем уже прошедшее время.
            const elapsed = Math.max(
                0,
                oldDuration - oldRemaining
            );

            tournamentState.timer = Math.max(
                0,
                safeDuration(newCurrentLevel) - elapsed
            );

            if (wasRunning) {
                if (tournamentState.timer > 0) {
                    timerEndsAt =
                        Date.now() + tournamentState.timer * 1000;
                } else {
                    stopTimer();
                    advanceLevel();
                    return;
                }
            }
        } else {
            // Клиентские значения таймера игнорируются.
            tournamentState.timer = oldRemaining;
            tournamentState.timerRunning = wasRunning;
        }

        saveState();
        broadcastState();
    });

    // Команды управления таймером от телефона.
    socket.on('timer-command', data => {
        if (!data || typeof data.action !== 'string') {
            return;
        }

        switch (data.action) {
            case 'start':
                startTimer();
                break;

            case 'pause':
                pauseTimer();
                break;

            case 'reset':
                resetTimer();
                break;

            case 'next':
                if (
                    tournamentState.currentLevel <
                    tournamentState.levels.length - 1
                ) {
                    goToLevel(tournamentState.currentLevel + 1);
                }
                break;

            case 'previous':
                if (tournamentState.currentLevel > 0) {
                    goToLevel(tournamentState.currentLevel - 1);
                }
                break;

            case 'go-to-level': {
                const index = Number(data.index);

                if (Number.isInteger(index)) {
                    goToLevel(index);
                }
                break;
            }

            default:
                console.warn(
                    'Неизвестная команда таймера:',
                    data.action
                );
        }
    });

    // Событие выбывания игрока.
    socket.on('player-eliminated', data => {
        if (!data || typeof data.nickname !== 'string') {
            return;
        }

        const nickname = data.nickname.trim();

        if (!nickname || nickname.length > 40) {
            return;
        }

        console.log(`Игрок выбыл из турнира: ${nickname}`);

        socket.broadcast.emit('player-eliminated', {
            nickname,
            eventId: Date.now()
        });
    });

    // Событие выполнения достижения.
    socket.on('achievement-completed', data => {
        console.log(
            'Получено событие achievement-completed:',
            data
        );

        if (!data || typeof data !== 'object') {
            console.warn(
                'Событие достижения отклонено: некорректные данные.'
            );
            return;
        }

        const achievementId = String(
            data.achievementId || ''
        ).trim();

        const name = String(data.name || '').trim();
        const icon = String(data.icon || '♠').trim();

        if (
            !achievementId ||
            achievementId.length > 100 ||
            !name ||
            name.length > 100 ||
            icon.length > 10
        ) {
            console.warn(
                'Событие достижения отклонено: неверные параметры.'
            );
            return;
        }

        console.log(`Отправляем на ТВ достижение: ${name}`);

        socket.broadcast.emit('achievement-completed', {
            achievementId,
            name,
            icon,
            eventId: data.eventId || Date.now()
        });
    });

    socket.on('disconnect', () => {
        console.log('Устройство отключилось:', socket.id);
    });
});

function shutdown() {
    console.log('\nСохранение состояния перед остановкой...');

    // Сохраняем актуальное время и останавливаем таймер.
    stopTimer();

    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    saveState();

    server.close(() => {
        process.exit(0);
    });

    setTimeout(() => {
        process.exit(0);
    }, 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '0.0.0.0', () => {
    console.log('POKEREZA TOURNAMENT запущен!');
    console.log(`Табло: http://localhost:${PORT}/display`);
    console.log(`Управление: http://localhost:${PORT}/remote`);
    console.log(`Файл сохранения: ${STATE_FILE}`);
    console.log('Серверный таймер активен.');
});
