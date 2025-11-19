/* global io */

const socket = io();
const DEFAULT_ROOM = 'global-room';
const MIN_PLAYERS = 2;

const state = {
  playerId: null,
  playerName: null,
  latest: null,
  roomId: DEFAULT_ROOM,
};

// Screens
const screens = {
  login: document.getElementById('login-screen'),
  lobby: document.getElementById('lobby-screen'),
  game: document.getElementById('game-screen'),
};

// Login elements
const loginErrorEl = document.getElementById('loginError');
const playerNameInput = document.getElementById('playerName');
const joinBtn = document.getElementById('joinBtn');

// Lobby elements
const lobbyStatusEl = document.getElementById('lobbyStatus');
const playerListEl = document.getElementById('playerList');
const startNowBtn = document.getElementById('startNowBtn');
const lobbyTipEl = document.getElementById('lobbyTip');

// Game HUD
const turnIndicatorEl = document.getElementById('turnIndicator');
const statusMessageEl = document.getElementById('statusMessage');
const deckCountEl = document.getElementById('deckCount');
const pendingDrawEl = document.getElementById('pendingDraw');
const directionEl = document.getElementById('directionIndicator');
const otherPlayersEl = document.getElementById('otherPlayers');
const playerHandEl = document.getElementById('playerHand');
const discardPileEl = document.getElementById('discardPile');
const topCardLabelEl = document.getElementById('topCardLabel');
const activeColorLabelEl = document.getElementById('activeColorLabel');

const drawBtn = document.getElementById('drawBtn');
const endTurnBtn = document.getElementById('endTurnBtn');
const toastEl = document.getElementById('toast');

const colorPickerEl = document.getElementById('colorPicker');
const winnerModalEl = document.getElementById('winnerModal');
const winnerMessageEl = document.getElementById('winnerMessage');
const playAgainBtn = document.getElementById('playAgainBtn');

let pendingWildCardId = null;

/**
 * UI helpers
 */
function showScreen(target) {
  Object.values(screens).forEach((screen) => screen.classList.add('hidden'));
  target.classList.remove('hidden');
}

function showToast(message, timeout = 2500) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  setTimeout(() => toastEl.classList.add('hidden'), timeout);
}

function renderLobby(data) {
  const minPlayers = data.minPlayers || MIN_PLAYERS;
  const maxPlayers = data.maxPlayers || 4;

  lobbyStatusEl.textContent = data.started
    ? 'Game in progress…'
    : `Waiting for players (${data.players.length}/${maxPlayers})`;
  playerListEl.innerHTML = '';
  data.players.forEach((player, index) => {
    const li = document.createElement('li');
    li.textContent = `${index + 1}. ${player.name}`;
    playerListEl.appendChild(li);
  });
  const canStart = !data.started && data.players.length >= minPlayers;
  if (startNowBtn) {
    startNowBtn.classList.toggle('hidden', !canStart);
    startNowBtn.disabled = !canStart;
  }
  if (lobbyTipEl) {
    lobbyTipEl.textContent = data.started
      ? 'Round running… please wait for the next game.'
      : `Need at least ${minPlayers} players. Click start when ready.`;
  }
  if (!state.playerName) return;
  if (data.players.some((p) => p.name === state.playerName)) {
    showScreen(screens.lobby);
  }
}

function renderGame(data) {
  state.latest = data;
  showScreen(screens.game);

  turnIndicatorEl.textContent = data.winner
    ? 'Round Complete'
    : data.you?.isYourTurn
    ? 'Your turn'
    : 'Opponent turn';
  statusMessageEl.textContent = data.status || '—';
  deckCountEl.textContent = data.deckCount ?? 0;
  pendingDrawEl.textContent = data.pendingDraw ?? 0;
  directionEl.textContent = data.direction === 1 ? '↻' : '↺';

  // render opponents
  otherPlayersEl.innerHTML = '';
  data.players
    .filter((p) => !p.isYou)
    .forEach((player) => {
      const div = document.createElement('div');
      div.className = 'cpu-card';
      if (player.isCurrent) div.classList.add('current');
      div.innerHTML = `
        <h3>${player.name}</h3>
        <p>Cards: ${player.cardCount}</p>
      `;
      otherPlayersEl.appendChild(div);
    });

  // discard pile
  discardPileEl.innerHTML = '';
  if (data.discardTop) {
    const img = document.createElement('img');
    img.src = cardImagePath(data.discardTop);
    img.alt = data.discardTop.label;
    discardPileEl.appendChild(img);
    topCardLabelEl.textContent = `Top Card: ${data.discardTop.label}`;
  } else {
    const img = document.createElement('img');
    img.src = './images/back.png';
    img.alt = 'No card';
    img.classList.add('empty');
    discardPileEl.appendChild(img);
    topCardLabelEl.textContent = 'Top Card: —';
  }

  activeColorLabelEl.textContent = `Active Color: ${
    data.activeColor ? data.activeColor.toUpperCase() : '—'
  }`;

  // player hand
  playerHandEl.innerHTML = '';
  if (data.you?.hand?.length) {
    data.you.hand.forEach((card) => {
      const img = document.createElement('img');
      img.src = cardImagePath(card);
      img.alt = card.label;
      if (!data.you.isYourTurn || data.winner) {
        img.classList.add('disabled');
      } else {
        img.addEventListener('click', () => handleCardClick(card));
      }
      playerHandEl.appendChild(img);
    });
  } else {
    const img = document.createElement('img');
    img.src = './images/empty.png';
    img.alt = 'Empty slot';
    img.classList.add('empty');
    playerHandEl.appendChild(img);
  }

  drawBtn.disabled = !(data.you?.canDraw);
  endTurnBtn.disabled = !data.you?.isYourTurn || data.winner;

  if (data.winner) {
    winnerMessageEl.textContent = `${data.winner.name} wins the round!`;
    winnerModalEl.classList.remove('hidden');
  } else {
    winnerModalEl.classList.add('hidden');
  }
}

function cardImagePath(card) {
  const actionMap = {
    skip: '10',
    reverse: '11',
    draw2: '12',
    wild: 'wild13',
    wild4: 'wild14',
  };

  if (card.type === 'wild' || card.type === 'wild4') {
    return `./images/${actionMap[card.type]}.png`;
  }
  const suffix = actionMap[card.value] || card.value;
  return `./images/${card.color}${suffix}.png`;
}

function handleCardClick(card) {
  if (!state.latest?.you?.isYourTurn || state.latest.winner) return;
  if (card.type === 'wild' || card.type === 'wild4') {
    pendingWildCardId = card.id;
    colorPickerEl.classList.add('active');
    colorPickerEl.classList.remove('hidden');
    return;
  }
  socket.emit('playCard', { roomId: state.roomId, cardId: card.id });
}

function submitWild(color) {
  if (!pendingWildCardId) return;
  socket.emit('playCard', {
    roomId: state.roomId,
    cardId: pendingWildCardId,
    declaredColor: color,
  });
  pendingWildCardId = null;
  colorPickerEl.classList.remove('active');
  colorPickerEl.classList.add('hidden');
}

/**
 * Events
 */
joinBtn.addEventListener('click', () => {
  const name = playerNameInput.value.trim();
  socket.emit('joinGame', { name, roomId: DEFAULT_ROOM }, (response) => {
    if (!response?.success) {
      loginErrorEl.textContent = response?.message || 'Unable to join lobby.';
      loginErrorEl.classList.remove('hidden');
      return;
    }
    loginErrorEl.classList.add('hidden');
    state.playerName = name;
    state.playerId = response.playerId;
    showScreen(screens.lobby);
  });
});

drawBtn.addEventListener('click', () => {
  socket.emit('drawCard', { roomId: state.roomId });
});

endTurnBtn.addEventListener('click', () => {
  socket.emit('endTurn', { roomId: state.roomId });
});

playAgainBtn.addEventListener('click', () => {
  socket.emit('requestNewGame', { roomId: state.roomId });
});

colorPickerEl.querySelectorAll('button').forEach((button) => {
  button.addEventListener('click', () => submitWild(button.dataset.color));
});

if (startNowBtn) {
  startNowBtn.addEventListener('click', () => {
    socket.emit('requestStartGame', { roomId: state.roomId });
  });
}

/**
 * Socket events
 */
socket.on('lobbyUpdate', (data) => renderLobby(data));
socket.on('gameState', (data) => renderGame(data));
socket.on('actionError', (message) => showToast(message));
socket.on('connect_error', () => showToast('Connection lost. Reconnecting…'));

