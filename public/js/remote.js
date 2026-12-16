const socket = io();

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

let state = {
  tournamentName: 'Pokereza Tournament',
  players: [],
  levels: defaultLevels.map(level => ({ ...level })),
  currentLevel: 0,
  timer: 600,
  timerRunning: false,
  achievements: []
};

let scheduleDrag = null;
let scheduleDragHoldTimer = null;
let scheduleDragListenersReady = false;
let applyingRemoteState = false;
const $ = id => document.getElementById(id);

function safeDuration(level) {
  const value = Number(level?.duration);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 600;
}

let scheduleItemCounter = 0;

function createScheduleItemId() {
  return `level-${Date.now()}-${++scheduleItemCounter}`;
}

function createScheduleItem(type, referenceIndex) {
  const reference = state.levels[referenceIndex];

  if (type === 'level') {
    const previousPlayLevel = state.levels
      .slice(0, referenceIndex + 1)
      .reverse()
      .find(item =>
        item.type !== 'break' &&
        item.type !== 'technical-break'
      );

    const nextPlayLevel = state.levels
      .slice(referenceIndex)
      .find(item =>
        item.type !== 'break' &&
        item.type !== 'technical-break'
      );

    const base = previousPlayLevel || nextPlayLevel;

    return {
      id: createScheduleItemId(),
      smallBlind: base ? Number(base.smallBlind) * 2 : 50,
      bigBlind: base ? Number(base.bigBlind) * 2 : 100,
      duration: 600
    };
  }

  if (type === 'break') {
    return {
      id: createScheduleItemId(),
      type: 'break',
      title: 'Перерыв',
      duration: 600
    };
  }

  return {
    id: createScheduleItemId(),
    type: 'technical-break',
    title: 'Технический перерыв',
    duration: 600
  };
}

function insertScheduleItem(index, position, type) {
  const insertIndex = position === 'before' ? index : index + 1;
  const item = createScheduleItem(type, index);

  const nextLevels = [...state.levels];
  nextLevels.splice(insertIndex, 0, item);

  commitSchedule(nextLevels, state.currentLevel, false);
}

function showInsertMenu(row, index, position) {
  const existing = row.querySelector('.schedule-insert-menu');

  if (existing) {
    existing.remove();
    return;
  }

  const menu = document.createElement('div');
  menu.className = 'schedule-insert-menu';

  const choices = [
    { type: 'level', label: 'Уровень' },
    { type: 'break', label: 'Перерыв' },
    { type: 'technical-break', label: 'Тех. перерыв' }
  ];

  choices.forEach(choice => {
    menu.appendChild(makeButton(choice.label, '', () => {
      const currentIndex = state.levels.findIndex(
        item => item.id === row.dataset.scheduleId
      );

      if (currentIndex === -1) return;

      insertScheduleItem(currentIndex, position, choice.type);
    }));
  });

  row.appendChild(menu);
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function cloneState() {
  return JSON.parse(JSON.stringify(state));
}

function sendState() {
  if (applyingRemoteState) return;
  socket.emit('state-update', cloneState());
}

function makeButton(text, className, handler, title = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  if (className) button.className = className;
  if (title) button.title = title;
  button.addEventListener('click', handler);
  return button;
}

// --------------------------------------------------
// ИКОНКИ ДОСТИЖЕНИЙ
// --------------------------------------------------

const achievementIcons = [
  { id: 'spade', symbol: '♠', label: 'Пика' },
  { id: 'heart', symbol: '♥', label: 'Черва' },
  { id: 'diamond', symbol: '♦', label: 'Бубна' },
  { id: 'club', symbol: '♣', label: 'Трефа' },
  { id: 'joker', symbol: '★', label: 'Джокер' },
  { id: 'crown', symbol: '♛', label: 'Корона' },
  { id: 'king', symbol: '♚', label: 'Король' },
  { id: 'queen', symbol: '♕', label: 'Дама' },
  { id: 'rook', symbol: '♜', label: 'Башня' },
  { id: 'knight', symbol: '♞', label: 'Конь' },
  { id: 'bishop', symbol: '♝', label: 'Слон' },
  { id: 'pawn', symbol: '♟', label: 'Пешка' },
  { id: 'star', symbol: '✦', label: 'Звезда' },
  { id: 'spark', symbol: '✧', label: 'Искра' },
  { id: 'chip', symbol: '◉', label: 'Фишка' },
  { id: 'chips', symbol: '◎', label: 'Стек фишек' },
  { id: 'dealer', symbol: '⊙', label: 'Кнопка дилера' },
  { id: 'allin', symbol: '⚑', label: 'All-in' },
  { id: 'target', symbol: '◎', label: 'Точность' },
  { id: 'diamond-cut', symbol: '◇', label: 'Бриллиант' },
  { id: 'medal', symbol: '✪', label: 'Медаль' },
  { id: 'trophy', symbol: '♜', label: 'Трофей' },
  { id: 'flame', symbol: '♨', label: 'Жаркая игра' },
  { id: 'lightning', symbol: 'ϟ', label: 'Молния' },
  { id: 'clover', symbol: '☘', label: 'Удача' },
  { id: 'eye', symbol: '◉', label: 'Чтение игры' },
  { id: 'shield', symbol: '⬡', label: 'Защита' },
  { id: 'gem', symbol: '◆', label: 'Самоцвет' },
  { id: 'ace', symbol: 'A', label: 'Туз' },
  { id: 'check', symbol: '✓', label: 'Победа' }
];

let selectedNewAchievementIcon = 'spade';
let achievementIconTarget = null;
let achievementIconPicker = null;

function iconInfo(iconId) {
  return achievementIcons.find(icon => icon.id === iconId) || achievementIcons[0];
}

function injectAchievementStyles() {
  if (document.getElementById('achievementControlsStyles')) return;

  const style = document.createElement('style');
  style.id = 'achievementControlsStyles';

  style.textContent = `
    .achievement-icon-symbol {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 34px;
      width: 34px;
      height: 34px;
      border: 1px solid rgba(198, 157, 91, .48);
      border-radius: 9px;
      color: #d7b477;
      background: linear-gradient(145deg, rgba(196,154,90,.13), rgba(0,0,0,.2));
      font-family: "Segoe UI Symbol", "Noto Sans Symbols", serif;
      font-size: 23px;
      line-height: 1;
      text-shadow: 0 0 10px rgba(215,180,119,.2);
    }

    .achievement-icon-picker-trigger {
      min-width: 42px;
      min-height: 38px;
      margin-right: 7px;
      border: 1px solid rgba(198,157,91,.55);
      border-radius: 8px;
      color: #d7b477;
      background: rgba(198,157,91,.09);
      font-family: "Segoe UI Symbol", "Noto Sans Symbols", serif;
      font-size: 23px;
      cursor: pointer;
    }

    .achievement-icon-picker {
      position: fixed;
      z-index: 100000;
      display: none;
      grid-template-columns: repeat(6, 42px);
      gap: 7px;
      padding: 12px;
      border: 1px solid rgba(198,157,91,.65);
      border-radius: 12px;
      background: linear-gradient(145deg, #1b1915, #090909);
      box-shadow: 0 12px 40px rgba(0,0,0,.75), 0 0 20px rgba(198,157,91,.12);
    }

    .achievement-icon-picker.open {
      display: grid;
    }

    .achievement-icon-option {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 42px;
      height: 42px;
      border: 1px solid rgba(198,157,91,.22);
      border-radius: 8px;
      color: #d7b477;
      background: rgba(255,255,255,.025);
      font-family: "Segoe UI Symbol", "Noto Sans Symbols", serif;
      font-size: 25px;
      cursor: pointer;
      transition: .15s ease;
    }

    .achievement-icon-option:hover,
    .achievement-icon-option.selected {
      border-color: #d7b477;
      background: rgba(198,157,91,.18);
      box-shadow: 0 0 12px rgba(198,157,91,.16);
    }

    .achievement-icon-option span {
      pointer-events: none;
    }

    .achievement-row {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .achievement-row.completed {
      opacity: .48;
      filter: grayscale(.85);
    }

    .achievement-row .achievement-name {
      flex: 1;
      min-width: 0;
    }

    .achievement-row.completed .achievement-name {
      text-decoration: line-through;
    }

    .achievement-complete-button {
      border-color: rgba(198,157,91,.45) !important;
    }

    .achievement-complete-button.is-completed {
      color: #c9a66d !important;
    }
  `;

  document.head.appendChild(style);
}

function ensureAchievementIconPicker() {
  if (achievementIconPicker) return achievementIconPicker;

  injectAchievementStyles();

  achievementIconPicker = document.createElement('div');
  achievementIconPicker.className = 'achievement-icon-picker';
  achievementIconPicker.setAttribute('role', 'dialog');
  achievementIconPicker.setAttribute('aria-label', 'Выбор иконки достижения');

  achievementIcons.forEach(icon => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'achievement-icon-option';
    option.title = icon.label;
    option.setAttribute('aria-label', icon.label);
    option.dataset.iconId = icon.id;

    const symbol = document.createElement('span');
    symbol.textContent = icon.symbol;
    option.appendChild(symbol);

    option.addEventListener('click', () => {
      chooseAchievementIcon(icon.id);
    });

    achievementIconPicker.appendChild(option);
  });

  document.body.appendChild(achievementIconPicker);

  document.addEventListener('click', event => {
    if (
      achievementIconPicker &&
      achievementIconPicker.classList.contains('open') &&
      !achievementIconPicker.contains(event.target) &&
      !event.target.closest('.achievement-icon-picker-trigger')
    ) {
      closeAchievementIconPicker();
    }
  });

  return achievementIconPicker;
}

function openAchievementIconPicker(button, target) {
  const picker = ensureAchievementIconPicker();
  achievementIconTarget = target;

  const rect = button.getBoundingClientRect();
  const pickerWidth = 306;

  const left = Math.max(
    8,
    Math.min(rect.left, window.innerWidth - pickerWidth - 8)
  );

  picker.style.left = `${left}px`;
  picker.style.top = `${Math.min(
    rect.bottom + 7,
    window.innerHeight - 300
  )}px`;

  picker.querySelectorAll('.achievement-icon-option').forEach(option => {
    const current = target.type === 'new'
      ? selectedNewAchievementIcon
      : state.achievements[target.index]?.icon || 'spade';

    option.classList.toggle(
      'selected',
      option.dataset.iconId === current
    );
  });

  picker.classList.add('open');
}

function closeAchievementIconPicker() {
  if (achievementIconPicker) {
    achievementIconPicker.classList.remove('open');
  }

  achievementIconTarget = null;
}

function chooseAchievementIcon(iconId) {
  if (!achievementIconTarget) return;

  if (achievementIconTarget.type === 'new') {
    selectedNewAchievementIcon = iconId;

    const trigger = $('achievementIconTrigger');

    if (trigger) {
      trigger.textContent = iconInfo(iconId).symbol;
      trigger.title = `Иконка: ${iconInfo(iconId).label}`;
    }
  } else {
    const achievement = state.achievements[achievementIconTarget.index];

    if (achievement) {
      achievement.icon = iconId;
      sendState();
      renderAchievements();
    }
  }

  closeAchievementIconPicker();
}

function createAchievementId() {
  return `achievement-${Date.now()}-${++createAchievementId.counter}`;
}

createAchievementId.counter = 0;

function setupAchievementIconControl() {
  injectAchievementStyles();

  const addButton = $('addAchievementBtn');

  if (!addButton || $('achievementIconTrigger')) return;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'achievementIconTrigger';
  trigger.className = 'achievement-icon-picker-trigger';
  trigger.textContent = iconInfo(selectedNewAchievementIcon).symbol;
  trigger.title = `Иконка: ${iconInfo(selectedNewAchievementIcon).label}`;
  trigger.setAttribute('aria-label', 'Выбрать иконку достижения');

  trigger.addEventListener('click', event => {
    event.stopPropagation();
    openAchievementIconPicker(trigger, { type: 'new' });
  });

  addButton.parentElement.insertBefore(trigger, addButton);
}

// --------------------------------------------------
// РАСПИСАНИЕ УРОВНЕЙ
// --------------------------------------------------

function commitSchedule(nextLevels, nextIndex = state.currentLevel, resetTimer = false) {
  const oldCurrent = state.currentLevel;

  state.levels = nextLevels;
  state.currentLevel = Math.max(0, Math.min(nextIndex, nextLevels.length - 1));

  if (!nextLevels.length) {
    state.levels = [{ smallBlind: 50, bigBlind: 100, duration: 600 }];
    state.currentLevel = 0;
  }

  if (resetTimer || oldCurrent !== state.currentLevel) {
    state.timer = safeDuration(state.levels[state.currentLevel]);
  } else {
    state.timer = Math.min(
      Math.max(0, Number(state.timer) || 0),
      safeDuration(state.levels[state.currentLevel])
    );
  }

  render();
  sendState();
}

function ensureScheduleDragStyles() {
  if ($('scheduleDragStyles')) return;

  const style = document.createElement('style');
  style.id = 'scheduleDragStyles';
  
style.textContent = `
  #levelsEditor {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .schedule-item {
    min-width: 0;
    margin: 0;
    padding: 11px;
  }

  .schedule-item-header {
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    flex-wrap: nowrap;
    gap: 5px;
  }

  .schedule-item-header strong {
    font-size: 13px;
  }

  .schedule-drag-hint {
    font-size: 10px;
    margin-left: auto;
  }

  .schedule-item.is-dragging {
    opacity: .4;
    outline: 2px dashed rgba(215,180,119,.85);
  }

  .schedule-item.drag-over {
    border-color: #d7b477;
    box-shadow: 0 0 0 2px rgba(215,180,119,.2);
  }

  .schedule-fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
  }

  .schedule-field {
    min-width: 0;
    flex: none;
  }

  .schedule-field input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 6px !important;
    font-size: 13px;
  }

  .break-type-label {
    grid-column: 1 / -1;
    padding: 5px 0;
  }

  .schedule-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-top: 10px;
  }

  .schedule-actions button {
    min-width: 0;
    min-height: 34px;
    padding: 6px 4px;
    font-size: 11px;
  }

  .schedule-insert-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-top: 6px;
  }

  .schedule-insert-actions button {
    min-width: 0;
    min-height: 34px;
    padding: 6px 3px;
    font-size: 11px;
    border-color: rgba(201,164,91,.4);
  }

  @media (min-width: 700px) {
    #levelsEditor {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (min-width: 1100px) {
    #levelsEditor {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
`;

  document.head.appendChild(style);
}


function setupScheduleDragListeners() {
  if (scheduleDragListenersReady) return;
  scheduleDragListenersReady = true;

  document.addEventListener('pointermove', event => {
    if (!scheduleDrag || event.pointerId !== scheduleDrag.pointerId) return;
    if (!scheduleDrag.started) return;

    event.preventDefault();

    const target = document.elementFromPoint(event.clientX, event.clientY);
    const targetRow = target?.closest('.schedule-item');
    const container = scheduleDrag.container;

    container.querySelectorAll('.schedule-item').forEach(row => {
      row.classList.remove('drag-over');
    });

    if (
      !targetRow ||
      targetRow === scheduleDrag.row ||
      targetRow.parentElement !== container
    ) return;

    targetRow.classList.add('drag-over');

    const rect = targetRow.getBoundingClientRect();
    const after =
      event.clientY > rect.top + rect.height / 2 ||
      (
        Math.abs(event.clientY - (rect.top + rect.height / 2)) <
        rect.height * 0.25 &&
        event.clientX > rect.left + rect.width / 2
      );

    if (after) {
      if (targetRow.nextElementSibling !== scheduleDrag.row) {
        container.insertBefore(scheduleDrag.row, targetRow.nextElementSibling);
      }
    } else if (targetRow !== scheduleDrag.row.nextElementSibling) {
      container.insertBefore(scheduleDrag.row, targetRow);
    }

    scheduleDrag.moved = true;
  }, { passive: false });

  const finishDrag = event => {
    if (!scheduleDrag || event.pointerId !== scheduleDrag.pointerId) return;

    clearTimeout(scheduleDragHoldTimer);
    scheduleDragHoldTimer = null;

    const drag = scheduleDrag;
    scheduleDrag = null;

    drag.row.classList.remove('is-dragging');

    drag.container.querySelectorAll('.schedule-item').forEach(row => {
      row.classList.remove('drag-over');
    });

    if (!drag.started || !drag.moved) return;

    const orderedIds = Array.from(drag.container.children)
      .filter(row => row.classList.contains('schedule-item'))
      .map(row => row.dataset.scheduleId);

    if (orderedIds.length !== state.levels.length) {
      renderSchedule();
      return;
    }

    const nextLevels = orderedIds.map(id =>
      state.levels.find(level => level.id === id)
    );

    if (nextLevels.some(level => !level)) {
      renderSchedule();
      return;
    }

    const nextCurrentIndex = nextLevels.findIndex(
      level => level.id === drag.originalCurrentId
    );

    state.levels = nextLevels;
    state.currentLevel = nextCurrentIndex >= 0
      ? nextCurrentIndex
      : state.currentLevel;

    render();
    sendState();
  };

  document.addEventListener('pointerup', finishDrag);
  document.addEventListener('pointercancel', finishDrag);

  document.addEventListener('contextmenu', event => {
    if (event.target.closest('.schedule-item-header')) {
      event.preventDefault();
    }
  });
}

function attachScheduleDrag(row, header) {
  header.addEventListener('pointerdown', event => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target.closest('button, input, select, textarea')) return;

    clearTimeout(scheduleDragHoldTimer);

    scheduleDrag = {
      row,
      container: row.parentElement,
      pointerId: event.pointerId,
      originalCurrentId: state.levels[state.currentLevel]?.id,
      started: false,
      moved: false
    };

    scheduleDragHoldTimer = setTimeout(() => {
      if (!scheduleDrag || scheduleDrag.pointerId !== event.pointerId) return;

      scheduleDrag.started = true;
      scheduleDrag.row.classList.add('is-dragging');
    }, 250);
  });
}


function renderSchedule() {
  const container = $('levelsEditor');
  container.innerHTML = '';

  ensureScheduleDragStyles();
  setupScheduleDragListeners();

  state.levels.forEach((level, index) => {
    const isBreak = level.type === 'break' || level.type === 'technical-break';

    const row = document.createElement('div');
    row.className = `schedule-item ${isBreak ? 'schedule-break' : ''} ${index === state.currentLevel ? 'is-current' : ''}`;
    row.dataset.scheduleId = level.id;

    const header = document.createElement('div');
    header.className = 'schedule-item-header';

    const title = document.createElement('strong');
    title.textContent = isBreak
      ? (level.type === 'technical-break'
          ? `Технический перерыв ${index + 1}`
          : `Перерыв ${index + 1}`)
      : `Уровень ${index + 1}`;

    header.appendChild(title);

    const active = document.createElement('span');
    active.className = 'schedule-current-label';
    active.textContent = index === state.currentLevel ? 'СЕЙЧАС' : '';
    header.appendChild(active);

    const dragHint = document.createElement('span');
    dragHint.className = 'schedule-drag-hint';
    dragHint.textContent = 'Удержать и перетащить';
    header.appendChild(dragHint);

    attachScheduleDrag(row, header);
    row.appendChild(header);

    const fields = document.createElement('div');
    fields.className = 'schedule-fields';

    if (!isBreak) {
      fields.appendChild(makeNumberField('Малый блайнд', level.smallBlind, value => {
        level.smallBlind = value;
        sendState();
      }));

      fields.appendChild(makeNumberField('Большой блайнд', level.bigBlind, value => {
        level.bigBlind = value;
        sendState();
      }));
    } else {
      const breakLabel = document.createElement('div');
      breakLabel.className = 'break-type-label';
      breakLabel.textContent = level.type === 'technical-break'
        ? 'Технический перерыв'
        : 'Обычный перерыв';
      fields.appendChild(breakLabel);
    }

    fields.appendChild(makeNumberField(
      'Длительность (мин.)',
      Math.round(safeDuration(level) / 60),
      value => {
        level.duration = value * 60;
        sendState();
        render();
      },
      1,
      240
    ));

    row.appendChild(fields);

    
const actions = document.createElement('div');
actions.className = 'schedule-actions';

actions.appendChild(makeButton('К текущему', '', () => {
  socket.emit('timer-command', {
    action: 'go-to-level',
    index: state.levels.findIndex(item => item.id === level.id)
  });
}));

actions.appendChild(makeButton('Удалить', 'danger-button', () => {
  if (state.levels.length === 1) {
    alert('В расписании должен остаться хотя бы один элемент.');
    return;
  }

  const updated = state.levels.filter(item => item.id !== level.id);
  const currentId = state.levels[state.currentLevel]?.id;
  let newIndex = updated.findIndex(item => item.id === currentId);

  if (newIndex === -1) {
    newIndex = Math.min(index, updated.length - 1);
  }

  commitSchedule(
    updated,
    newIndex,
    currentId === level.id
  );
}));

row.appendChild(actions);

const insertActions = document.createElement('div');
insertActions.className = 'schedule-insert-actions';

const addBefore = makeButton('← +', '', () => {
  showInsertMenu(row, index, 'before');
});
addBefore.title = 'Добавить перед элементом';

const addAfter = makeButton('+ →', '', () => {
  showInsertMenu(row, index, 'after');
});
addAfter.title = 'Добавить после элемента';

insertActions.append(addBefore, addAfter);
row.appendChild(insertActions);

    container.appendChild(row);
  });
}


function makeNumberField(labelText, value, onCommit, min = 0, max = 100000000) {
  const wrapper = document.createElement('label');
  wrapper.className = 'schedule-field';

  const label = document.createElement('span');
  label.textContent = labelText;

  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(min);
  input.max = String(max);
  input.step = '1';
  input.value = String(Number(value) || 0);

  input.addEventListener('change', () => {
    let next = Math.floor(Number(input.value));

    if (!Number.isFinite(next)) next = min;

    next = Math.max(min, Math.min(max, next));
    input.value = String(next);

    onCommit(next);
  });

  wrapper.append(label, input);
  return wrapper;
}

// --------------------------------------------------
// УЧАСТНИКИ
// --------------------------------------------------

function renderPlayers() {
  const container = $('remotePlayersList');
  container.innerHTML = '';

  state.players.forEach((player, index) => {
    const row = document.createElement('div');
    row.className = 'remote-row';

    const name = document.createElement('span');
    name.textContent = player.name || 'Без имени';

    const status = makeButton(
      player.eliminated ? 'Вернуть' : 'Выбыл',
      '',
      () => {
        const wasEliminated = Boolean(state.players[index].eliminated);

        state.players[index].eliminated = !wasEliminated;

        if (!wasEliminated) {
          socket.emit('player-eliminated', {
            nickname: String(state.players[index].name || 'Игрок').trim()
          });
        }

        sendState();
        renderPlayers();
      }
    );

    const remove = makeButton('Удалить', 'danger-button', () => {
      state.players.splice(index, 1);
      sendState();
      renderPlayers();
    });

    row.append(name, status, remove);
    container.appendChild(row);
  });
}

// --------------------------------------------------
// ДОСТИЖЕНИЯ
// --------------------------------------------------

function renderAchievements() {
  const container = $('remoteAchievementsList');
  container.innerHTML = '';

  state.achievements.forEach((achievement, index) => {
    const row = document.createElement('div');

    row.className = `remote-row achievement-row ${achievement.completed ? 'completed' : ''}`;

    const iconButton = makeButton(
      iconInfo(achievement.icon).symbol,
      'achievement-icon-picker-trigger',
      () => openAchievementIconPicker(iconButton, { type: 'existing', index }),
      `Изменить иконку: ${iconInfo(achievement.icon).label}`
    );

    iconButton.setAttribute('aria-label', 'Изменить иконку достижения');

    const name = document.createElement('span');
    name.className = 'achievement-name';
    name.textContent = achievement.name || 'Достижение';

    const status = makeButton(
      achievement.completed ? 'Вернуть' : 'Выполнить',
      `achievement-complete-button ${achievement.completed ? 'is-completed' : ''}`,
      () => {
        const wasCompleted = Boolean(state.achievements[index].completed);

        state.achievements[index].completed = !wasCompleted;

        // Сначала отправляем обновлённое состояние на сервер.
        sendState();

        // Уведомление отправляем только после выполнения.
        if (!wasCompleted) {
          socket.emit('achievement-completed', {
            achievementId: state.achievements[index].id,
            name: state.achievements[index].name,
            icon: iconInfo(state.achievements[index].icon).symbol,
            eventId: Date.now()
          });
        }

        renderAchievements();
      }
    );

    const remove = makeButton('Удалить', 'danger-button', () => {
      state.achievements.splice(index, 1);
      sendState();
      renderAchievements();
    });

    row.append(iconButton, name, status, remove);
    container.appendChild(row);
  });
}
// --------------------------------------------------
// ОБЩЕЕ ОТОБРАЖЕНИЕ
// --------------------------------------------------

function render() {
  $('tournamentNameInput').value = state.tournamentName || '';
  $('remoteTimer').textContent = formatTime(state.timer);

  renderSchedule();
  renderPlayers();
  renderAchievements();
}

function sendTimerCommand(action) {
  socket.emit('timer-command', { action });
}


// --------------------------------------------------
// SOCKET.IO
// --------------------------------------------------

socket.on('connect', () => {
  $('connectionStatus').textContent = 'Подключено';
  $('connectionStatus').style.color = '#57c98b';
});

socket.on('disconnect', () => {
  $('connectionStatus').textContent = 'Нет соединения';
  $('connectionStatus').style.color = '#d66';
});

socket.on('state-update', newState => {
  if (!newState || typeof newState !== 'object') return;

  applyingRemoteState = true;

  state = { ...state, ...newState };

  state.levels = Array.isArray(state.levels) && state.levels.length
    ? state.levels
    : defaultLevels.map(x => ({ ...x }));

  state.currentLevel = Math.max(
    0,
    Math.min(Number(state.currentLevel) || 0, state.levels.length - 1)
  );

  state.timer = Math.max(0, Number(state.timer) || 0);

  state.achievements = Array.isArray(state.achievements)
    ? state.achievements.map((achievement, index) => {
        if (typeof achievement === 'string') {
          return {
            id: `achievement-legacy-${index}`,
            name: achievement,
            icon: 'spade',
            completed: false
          };
        }

        return {
          ...achievement,
          id: achievement.id || `achievement-legacy-${index}`,
          name: achievement.name || achievement.title || 'Достижение',
          icon: achievement.icon || 'spade',
          completed: Boolean(achievement.completed)
        };
      })
    : [];

  render();
  applyingRemoteState = false;
});

// --------------------------------------------------
// ОБРАБОТЧИКИ КНОПОК
// --------------------------------------------------

$('saveNameBtn').addEventListener('click', () => {
  state.tournamentName = $('tournamentNameInput').value.trim() || 'Pokereza Tournament';
  sendState();
  render();
});

const addLevelButton = $('addLevelBtn');
if (addLevelButton) addLevelButton.addEventListener('click', () => {
  const lastPlayLevel = [...state.levels]
    .reverse()
    .find(x => x.type !== 'break' && x.type !== 'technical-break');

  const smallBlind = lastPlayLevel
    ? Number(lastPlayLevel.smallBlind) * 2
    : 50;

  const bigBlind = lastPlayLevel
    ? Number(lastPlayLevel.bigBlind) * 2
    : 100;

  const levels = [
    ...state.levels,
    { smallBlind, bigBlind, duration: 600 }
  ];

  commitSchedule(levels, state.currentLevel, false);
});

const addBreakButton = $('addBreakBtn');
if (addBreakButton) addBreakButton.addEventListener('click', () => {
  const levels = [
    ...state.levels,
    { type: 'break', title: 'Перерыв', duration: 600 }
  ];

  commitSchedule(levels, state.currentLevel, false);
});

const addTechnicalBreakButton = $('addTechnicalBreakBtn');
if (addTechnicalBreakButton) addTechnicalBreakButton.addEventListener('click', () => {
  const levels = [
    ...state.levels,
    { type: 'technical-break', title: 'Технический перерыв', duration: 600 }
  ];

  commitSchedule(levels, state.currentLevel, false);
});

$('addPlayerBtn').addEventListener('click', () => {
  const name = $('playerNameInput').value.trim();

  if (!name) return;

  state.players.push({ name, eliminated: false });
  $('playerNameInput').value = '';

  sendState();
  renderPlayers();
});

$('addAchievementBtn').addEventListener('click', () => {
  const name = $('achievementNameInput').value.trim();

  if (!name) return;

  state.achievements.push({
    id: createAchievementId(),
    name,
    icon: selectedNewAchievementIcon,
    completed: false
  });

  $('achievementNameInput').value = '';
  selectedNewAchievementIcon = 'spade';

  const iconTrigger = $('achievementIconTrigger');

  if (iconTrigger) {
    iconTrigger.textContent = iconInfo(selectedNewAchievementIcon).symbol;
    iconTrigger.title = `Иконка: ${iconInfo(selectedNewAchievementIcon).label}`;
  }

  sendState();
  renderAchievements();
});

$('startBtn').addEventListener('click', () => {
  sendTimerCommand('start');
});

$('pauseBtn').addEventListener('click', () => {
  sendTimerCommand('pause');
});

$('resetBtn').addEventListener('click', () => {
  sendTimerCommand('reset');
});

$('nextLevelBtn').addEventListener('click', () => {
  sendTimerCommand('next');
});

$('prevLevelBtn').addEventListener('click', () => {
  sendTimerCommand('previous');
});

// --------------------------------------------------
// ЗАПУСК
// --------------------------------------------------

setupAchievementIconControl();
render();
