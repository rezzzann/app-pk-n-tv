const socket = io();

let tournamentState = {
  tournamentName: 'Pokereza Tournament',
  players: [],
  levels: [],
  currentLevel: 0,
  timer: 600,
  timerRunning: false,
  achievements: []
};

const $ = id => document.getElementById(id);

const elements = {
  tournamentName: $('tournamentName'),
  levelNumber: $('levelNumber'),
  timer: $('timer'),
  smallBlind: $('smallBlind'),
  bigBlind: $('bigBlind'),
  nextBlinds: $('nextBlinds'),
  breakCountdown: $('breakCountdown'),
  playersList: $('playersList'),
  achievementsList: $('achievementsList'),
  breakOverlay: $('breakOverlay'),
  breakModalType: $('breakModalType'),
  breakModalTitle: $('breakModalTitle'),
  breakModalTimer: $('breakModalTimer'),
  breakModalNext: $('breakModalNext')
};

let displayClock = null;

// --------------------------------------------------
// ОКНО ВЫБЫВАНИЯ ИГРОКА
// --------------------------------------------------

let eliminationOverlay = null;
let eliminationTimeout = null;
let lastEliminationEventId = null;

function createEliminationOverlay() {
  if (eliminationOverlay) return eliminationOverlay;

  const style = document.createElement('style');

  style.textContent = `
    #eliminationOverlay {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 30px;
      box-sizing: border-box;
      background: rgba(0, 0, 0, 0.88);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition:
        opacity 0.45s ease,
        visibility 0.45s ease;
    }

    #eliminationOverlay.visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }

    #eliminationOverlay .elimination-window {
      position: relative;
      width: min(850px, 90vw);
      padding: 65px 45px;
      box-sizing: border-box;
      text-align: center;
      background:
        radial-gradient(
          ellipse at 50% 0%,
          rgba(120, 25, 25, 0.32),
          transparent 65%
        ),
        linear-gradient(145deg, #171313, #090909 75%);
      border: 1px solid rgba(190, 130, 65, 0.65);
      border-radius: 22px;
      box-shadow:
        0 0 35px rgba(160, 35, 25, 0.22),
        0 0 90px rgba(0, 0, 0, 0.8),
        inset 0 0 35px rgba(160, 35, 25, 0.08);
      transform: translateY(35px) scale(0.94);
      opacity: 0;
      transition:
        transform 0.55s cubic-bezier(0.2, 0.8, 0.2, 1),
        opacity 0.45s ease;
    }

    #eliminationOverlay.visible .elimination-window {
      transform: translateY(0) scale(1);
      opacity: 1;
    }

    #eliminationOverlay .elimination-line {
      width: 110px;
      height: 2px;
      margin: 0 auto 30px;
      background: linear-gradient(
        90deg,
        transparent,
        #c49a5a,
        transparent
      );
      box-shadow: 0 0 12px rgba(196, 154, 90, 0.45);
    }

    #eliminationOverlay .elimination-label {
      margin-bottom: 24px;
      color: #c49a5a;
      font-size: clamp(16px, 2vw, 23px);
      font-weight: 600;
      letter-spacing: 0.35em;
      text-transform: uppercase;
    }

    #eliminationOverlay .elimination-nickname {
      margin: 0 0 30px;
      color: #f0dfc1;
      font-size: clamp(34px, 6vw, 68px);
      font-weight: 700;
      letter-spacing: 0.04em;
      line-height: 1.15;
      overflow-wrap: anywhere;
      text-shadow:
        0 0 20px rgba(196, 154, 90, 0.18);
    }

    #eliminationOverlay .elimination-status {
      color: #c34a40;
      font-size: clamp(22px, 3.5vw, 38px);
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      text-shadow:
        0 0 18px rgba(195, 74, 64, 0.25);
    }

    #eliminationOverlay .elimination-bottom-line {
      width: 180px;
      height: 1px;
      margin: 34px auto 0;
      background: linear-gradient(
        90deg,
        transparent,
        rgba(196, 154, 90, 0.75),
        transparent
      );
    }

    @media (max-width: 600px) {
      #eliminationOverlay .elimination-window {
        padding: 45px 22px;
      }

      #eliminationOverlay .elimination-label {
        letter-spacing: 0.2em;
      }

      #eliminationOverlay .elimination-status {
        letter-spacing: 0.06em;
      }
    }
  `;

  document.head.appendChild(style);

  eliminationOverlay = document.createElement('div');
  eliminationOverlay.id = 'eliminationOverlay';
  eliminationOverlay.setAttribute('aria-hidden', 'true');

  eliminationOverlay.innerHTML = `
    <div class="elimination-window">
      <div class="elimination-line"></div>
      <div class="elimination-label">Pokereza Tournament</div>
      <div class="elimination-nickname"></div>
      <div class="elimination-status">ВЫБЫЛ ИЗ ТУРНИРА</div>
      <div class="elimination-bottom-line"></div>
    </div>
  `;

  document.body.appendChild(eliminationOverlay);

  return eliminationOverlay;
}

function showPlayerEliminated(data) {
  if (!data || typeof data.nickname !== 'string') return;

  const nickname = data.nickname.trim();

  if (!nickname) return;

  // Защита от повторной обработки одного события.
  if (
    data.eventId !== undefined &&
    data.eventId === lastEliminationEventId
  ) {
    return;
  }

  if (data.eventId !== undefined) {
    lastEliminationEventId = data.eventId;
  }

  const overlay = createEliminationOverlay();

  const nicknameElement = overlay.querySelector(
    '.elimination-nickname'
  );

  nicknameElement.textContent = nickname;

  // Если окно уже открыто, перезапускаем время показа.
  if (eliminationTimeout) {
    clearTimeout(eliminationTimeout);
    eliminationTimeout = null;
  }

  overlay.classList.remove('visible');
  overlay.setAttribute('aria-hidden', 'true');

  // Перезапуск CSS-анимации.
  void overlay.offsetWidth;

  overlay.classList.add('visible');
  overlay.setAttribute('aria-hidden', 'false');

  eliminationTimeout = setTimeout(() => {
    overlay.classList.remove('visible');
    overlay.setAttribute('aria-hidden', 'true');
    eliminationTimeout = null;
  }, 5000);
}

// Получаем событие от сервера, когда организатор нажимает «Выбыл».
socket.on('player-eliminated', showPlayerEliminated);


// --------------------------------------------------
// ОКНО ВЫПОЛНЕННОГО ДОСТИЖЕНИЯ
// --------------------------------------------------

let achievementOverlay = null;
let achievementTimeout = null;
let lastAchievementEventId = null;

const achievementIconSymbols = {
  spade: '♠',
  heart: '♥',
  diamond: '♦',
  club: '♣',
  cards: '🂡',
  card: '▰',
  chip: '◉',
  chips: '◉',
  'chip-stack': '◉',
  trophy: '♛',
  crown: '♔',
  star: '✦',
  medal: '✧',
  table: '▱',
  dealer: '◎',
  button: '◎',
  fire: '✹',
  lightning: 'ϟ',
  royal: '♕',
  ace: 'A',
  king: 'K',
  queen: 'Q',
  jack: 'J',
  ten: '10',
  diamond: '♦',
  club: '♣',
  spades: '♠',
  hearts: '♥',
  roulette: '◉',
  target: '◎',
  shield: '⬡'
};

function getAchievementIcon(icon) {
  const value = String(icon || 'spade').trim();

  if (achievementIconSymbols[value]) {
    return achievementIconSymbols[value];
  }

  // Если в состоянии уже сохранён сам символ, показываем его без изменений.
  if (value.length <= 4 && !/^[a-z0-9_-]+$/i.test(value)) {
    return value;
  }

  return '♠';
}

function createAchievementOverlay() {
  if (achievementOverlay) return achievementOverlay;

  const style = document.createElement('style');

  style.textContent = `
    #achievementOverlay {
      position: fixed;
      inset: 0;
      z-index: 100000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 30px;
      box-sizing: border-box;
      background: rgba(0, 0, 0, 0.86);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.45s ease, visibility 0.45s ease;
    }

    #achievementOverlay.visible {
      opacity: 1;
      visibility: visible;
    }

    #achievementOverlay .achievement-window {
      position: relative;
      width: min(820px, 90vw);
      padding: 58px 42px;
      box-sizing: border-box;
      text-align: center;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(196, 154, 90, 0.2), transparent 65%),
        linear-gradient(145deg, #171711, #080a08 75%);
      border: 1px solid rgba(196, 154, 90, 0.75);
      border-radius: 22px;
      box-shadow:
        0 0 40px rgba(196, 154, 90, 0.2),
        0 0 90px rgba(0, 0, 0, 0.8),
        inset 0 0 35px rgba(196, 154, 90, 0.07);
      transform: translateY(35px) scale(0.94);
      opacity: 0;
      transition: transform 0.55s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.45s ease;
    }

    #achievementOverlay.visible .achievement-window {
      transform: translateY(0) scale(1);
      opacity: 1;
    }

    #achievementOverlay .achievement-line {
      width: 110px;
      height: 2px;
      margin: 0 auto 28px;
      background: linear-gradient(90deg, transparent, #c49a5a, transparent);
      box-shadow: 0 0 12px rgba(196, 154, 90, 0.45);
    }

    #achievementOverlay .achievement-label {
      margin-bottom: 25px;
      color: #c49a5a;
      font-size: clamp(16px, 2vw, 23px);
      font-weight: 600;
      letter-spacing: 0.32em;
      text-transform: uppercase;
    }

    #achievementOverlay .achievement-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 112px;
      height: 112px;
      margin: 0 auto 28px;
      color: #e7c783;
      font-family: Georgia, serif;
      font-size: 68px;
      line-height: 1;
      border: 1px solid rgba(196, 154, 90, 0.55);
      border-radius: 50%;
      background: radial-gradient(circle, rgba(196, 154, 90, 0.17), rgba(0, 0, 0, 0.2) 70%);
      box-shadow: 0 0 32px rgba(196, 154, 90, 0.16), inset 0 0 22px rgba(196, 154, 90, 0.08);
      text-shadow: 0 0 22px rgba(231, 199, 131, 0.35);
    }

    #achievementOverlay .achievement-name {
      margin: 0;
      color: #f0dfc1;
      font-size: clamp(32px, 5.5vw, 62px);
      font-weight: 700;
      letter-spacing: 0.035em;
      line-height: 1.15;
      overflow-wrap: anywhere;
      text-shadow: 0 0 20px rgba(196, 154, 90, 0.2);
    }

    #achievementOverlay .achievement-bottom-line {
      width: 180px;
      height: 1px;
      margin: 32px auto 0;
      background: linear-gradient(90deg, transparent, rgba(196, 154, 90, 0.75), transparent);
    }

    @media (max-width: 600px) {
      #achievementOverlay .achievement-window {
        padding: 42px 22px;
      }

      #achievementOverlay .achievement-label {
        letter-spacing: 0.18em;
      }
    }
  `;

  document.head.appendChild(style);

  achievementOverlay = document.createElement('div');
  achievementOverlay.id = 'achievementOverlay';
  achievementOverlay.setAttribute('aria-hidden', 'true');

  const windowElement = document.createElement('div');
  windowElement.className = 'achievement-window';

  const line = document.createElement('div');
  line.className = 'achievement-line';

  const label = document.createElement('div');
  label.className = 'achievement-label';
  label.textContent = 'Pokereza Tournament';

  const icon = document.createElement('div');
  icon.className = 'achievement-icon';

  const name = document.createElement('h2');
  name.className = 'achievement-name';

  const bottomLine = document.createElement('div');
  bottomLine.className = 'achievement-bottom-line';

  windowElement.append(line, label, icon, name, bottomLine);
  achievementOverlay.appendChild(windowElement);
  document.body.appendChild(achievementOverlay);

  return achievementOverlay;
}

function showAchievementCompleted(data) {
  if (!data || typeof data.name !== 'string') return;

  const name = data.name.trim();
  if (!name) return;

  if (data.eventId !== undefined && data.eventId === lastAchievementEventId) {
    return;
  }

  if (data.eventId !== undefined) {
    lastAchievementEventId = data.eventId;
  }

  const overlay = createAchievementOverlay();
  overlay.querySelector('.achievement-icon').textContent =
    getAchievementIcon(data.icon);
  overlay.querySelector('.achievement-name').textContent = name;

  if (achievementTimeout) {
    clearTimeout(achievementTimeout);
    achievementTimeout = null;
  }

  overlay.classList.remove('visible');
  overlay.setAttribute('aria-hidden', 'true');

  // Перезапуск CSS-анимации при каждом новом выполнении.
  void overlay.offsetWidth;

  overlay.classList.add('visible');
  overlay.setAttribute('aria-hidden', 'false');

  achievementTimeout = setTimeout(() => {
    overlay.classList.remove('visible');
    overlay.setAttribute('aria-hidden', 'true');
    achievementTimeout = null;
  }, 5000);
}

// Сервер отправляет событие всем клиентам, кроме панели организатора.
socket.on('achievement-completed', showAchievementCompleted);


// --------------------------------------------------
// ОСНОВНАЯ ЛОГИКА ЭКРАНА
// --------------------------------------------------

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));

  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function durationOf(level) {
  const duration = Number(level?.duration);

  return Number.isFinite(duration) && duration > 0
    ? Math.floor(duration)
    : 600;
}

function isBreak(level) {
  return level?.type === 'break' || level?.type === 'technical-break';
}

function nextPlayableLevel(startIndex) {
  const levels = tournamentState.levels || [];

  for (let i = startIndex; i < levels.length; i++) {
    if (!isBreak(levels[i])) return levels[i];
  }

  return null;
}

function renderPlayers() {
  const players = tournamentState.players || [];

  elements.playersList.innerHTML = '';

  if (!players.length) {
    elements.playersList.textContent = 'Ожидание участников...';
    return;
  }

  players.forEach(player => {
    const name = typeof player === 'string' ? player : player.name;
    const eliminated = typeof player === 'object' && player.eliminated;

    const item = document.createElement('div');

    item.className = eliminated ? 'player eliminated' : 'player';
    item.textContent = name || 'Без имени';

    elements.playersList.appendChild(item);
  });
}

function renderAchievements() {
  elements.achievementsList.innerHTML = '';

  (tournamentState.achievements || []).forEach(achievement => {
    const item = document.createElement('div');
    const completed = Boolean(achievement && achievement.completed);

    item.className = completed
      ? 'player achievement-completed'
      : 'player achievement-active';

    item.style.display = 'flex';
    item.style.alignItems = 'center';
    item.style.gap = 'var(--achievement-item-gap, 8px)';
    item.style.transition = 'opacity 0.25s ease, filter 0.25s ease';

    if (completed) {
      item.style.opacity = '0.38';
      item.style.filter = 'grayscale(1)';
    }

    const icon = document.createElement('span');
    icon.className = 'achievement-list-icon';
    icon.textContent = getAchievementIcon(achievement?.icon);
    icon.style.display = 'inline-flex';
    icon.style.alignItems = 'center';
    icon.style.justifyContent = 'center';
    icon.style.flex = '0 0 var(--achievement-icon-size, 22px)';
    icon.style.width = 'var(--achievement-icon-size, 22px)';
    icon.style.height = 'var(--achievement-icon-size, 22px)';
    icon.style.color = '#d7b36d';
    icon.style.fontFamily = 'Georgia, serif';
    icon.style.fontSize = 'var(--achievement-icon-size, 22px)';
    icon.style.lineHeight = '1';

    const name = document.createElement('span');
    name.className = 'achievement-list-name';
    name.textContent =
      achievement?.name || achievement?.title || 'Достижение';

    item.append(icon, name);
    elements.achievementsList.appendChild(item);
  });

  requestAnimationFrame(fitAchievements);
}
// Автоматическая подгонка всех достижений под высоту панели.
function fitAchievements() {
  const list = elements.achievementsList;

  if (!list || !list.children.length) return;

  const minScale = 0.55;
  const maxScale = 1.25;

  function applyScale(scale) {
    list.style.setProperty(
      '--achievement-font-size',
      `${12 * scale}px`
    );

    list.style.setProperty(
      '--achievement-padding',
      `${8 * scale}px`
    );

    list.style.setProperty(
      '--achievement-icon-size',
      `${22 * scale}px`
    );

    list.style.setProperty(
      '--achievement-item-gap',
      `${8 * scale}px`
    );

    list.style.setProperty(
      '--achievement-list-gap',
      `${8 * scale}px`
    );
  }

  function fits() {
    return list.scrollHeight <= list.clientHeight + 1;
  }

  // Сначала проверяем максимально комфортный размер.
  applyScale(maxScale);

  if (fits()) return;

  // Ищем наибольший размер, при котором помещается весь текст.
  let low = minScale;
  let high = maxScale;

  applyScale(minScale);

  if (!fits()) {
    return;
  }

  for (let i = 0; i < 14; i++) {
    const middle = (low + high) / 2;

    applyScale(middle);

    if (fits()) {
      low = middle;
    } else {
      high = middle;
    }
  }

  applyScale(low);
}
function renderBreakCountdown(current, currentIndex) {
  const levels = tournamentState.levels || [];

  if (isBreak(current)) {
    elements.breakCountdown.textContent = 'СЕЙЧАС';
    return;
  }

  let seconds = Math.max(0, Number(tournamentState.timer) || 0);
  let found = false;

  for (let i = currentIndex + 1; i < levels.length; i++) {
    if (isBreak(levels[i])) {
      found = true;
      break;
    }

    seconds += durationOf(levels[i]);
  }

  elements.breakCountdown.textContent = found
    ? formatTime(seconds)
    : '—';
}
// Подгонка текущих блайндов под ширину каждой колонки.
function fitCurrentBlinds() {
  const values = [
    elements.smallBlind,
    elements.bigBlind
  ];

  values.forEach(value => {
    if (!value) return;

    // Сбрасываем предыдущий размер, чтобы можно было увеличить цифры,
    // если новое значение короче.
    value.style.fontSize = '';

    const availableWidth = value.clientWidth;

    if (!availableWidth) return;

    const baseSize =
      parseFloat(getComputedStyle(value).fontSize) || 100;

    const minSize = 18;

    function fits(size) {
      value.style.fontSize = `${size}px`;
      return value.scrollWidth <= availableWidth + 1;
    }

    if (fits(baseSize)) return;

    let low = minSize;
    let high = baseSize;

    if (!fits(minSize)) {
      value.style.fontSize = `${minSize}px`;
      return;
    }

    for (let i = 0; i < 16; i++) {
      const middle = (low + high) / 2;

      if (fits(middle)) {
        low = middle;
      } else {
        high = middle;
      }
    }

    value.style.fontSize = `${low}px`;
  });
}
function renderBreakOverlay(current, currentIndex) {
  const active = isBreak(current);

  elements.breakOverlay.classList.toggle('visible', active);

  elements.breakOverlay.setAttribute(
    'aria-hidden',
    active ? 'false' : 'true'
  );

  if (!active) return;

  const technical = current.type === 'technical-break';
  const next = nextPlayableLevel(currentIndex + 1);

  elements.breakModalTitle.textContent = technical
    ? (current.title || 'Технический перерыв')
    : (current.title && current.title !== 'Перерыв'
        ? current.title
        : 'Перерыв');

  elements.breakModalTimer.textContent = formatTime(
    tournamentState.timer
  );

  elements.breakModalNext.textContent = next
    ? `${next.smallBlind} / ${next.bigBlind}`
    : 'Турнир завершён';
}

function renderDisplay() {
  const levels = tournamentState.levels || [];

  const currentIndex = Math.max(
    0,
    Math.min(
      Number(tournamentState.currentLevel) || 0,
      Math.max(0, levels.length - 1)
    )
  );

  const current = levels[currentIndex];

  elements.tournamentName.textContent =
    tournamentState.tournamentName || 'Pokereza Tournament';

  elements.timer.textContent = formatTime(tournamentState.timer);

  if (current && isBreak(current)) {
    elements.levelNumber.textContent =
      current.type === 'technical-break'
        ? 'Технический перерыв'
        : 'Перерыв';

    elements.smallBlind.textContent = '—';
    elements.bigBlind.textContent = '—';

  } else if (current) {
    elements.levelNumber.textContent = `Уровень ${currentIndex + 1}`;

    elements.smallBlind.textContent = current.smallBlind ?? '—';
    elements.bigBlind.textContent = current.bigBlind ?? '—';

  } else {
    elements.levelNumber.textContent = 'Ожидание турнира';

    elements.smallBlind.textContent = '—';
    elements.bigBlind.textContent = '—';
  }

  const next = nextPlayableLevel(currentIndex + 1);

  elements.nextBlinds.textContent = next
    ? `${next.smallBlind} / ${next.bigBlind}`
    : '—';

  renderBreakCountdown(current, currentIndex);
  renderBreakOverlay(current, currentIndex);
   renderPlayers();
  renderAchievements();

  requestAnimationFrame(fitCurrentBlinds);
}
// --------------------------------------------------
// ПОДКЛЮЧЕНИЕ И ОБНОВЛЕНИЕ СОСТОЯНИЯ
// --------------------------------------------------

socket.on('state-update', newState => {
  if (!newState || typeof newState !== 'object') return;

  tournamentState = {
    ...tournamentState,
    ...newState
  };

  renderDisplay();
});

// --------------------------------------------------
// ПОЛНОЭКРАННЫЙ РЕЖИМ
// --------------------------------------------------

$('fullscreenBtn').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

// --------------------------------------------------
// ПЕРВИЧНЫЙ ЗАПУСК
// --------------------------------------------------
// Пересчёт размеров при изменении доступной области.
const blindsContainer = document.querySelector('.blinds');

if (blindsContainer && typeof ResizeObserver !== 'undefined') {
  const blindsResizeObserver = new ResizeObserver(() => {
    requestAnimationFrame(fitCurrentBlinds);
  });

  blindsResizeObserver.observe(blindsContainer);
}

window.addEventListener('resize', () => {
  requestAnimationFrame(fitCurrentBlinds);
});

if (document.fonts?.ready) {
  document.fonts.ready.then(() => {
    requestAnimationFrame(fitCurrentBlinds);
  });
}
const achievementsPanel = document.querySelector('.achievements-panel');

if (achievementsPanel && typeof ResizeObserver !== 'undefined') {
  const achievementsResizeObserver = new ResizeObserver(() => {
    requestAnimationFrame(fitAchievements);
  });

  achievementsResizeObserver.observe(achievementsPanel);
}

window.addEventListener('resize', () => {
  requestAnimationFrame(fitAchievements);
});

if (document.fonts?.ready) {
  document.fonts.ready.then(() => {
    requestAnimationFrame(fitAchievements);
  });
}
renderDisplay();
