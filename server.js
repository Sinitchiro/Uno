const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mysql = require('mysql2/promise');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;
const DEFAULT_ROOM = 'global-room';
const MYSQL_CONFIG = {
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT) || 3306,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
};

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
let dbPoolPromise = null;

const isDbConfigured = () =>
  Boolean(
    MYSQL_CONFIG.host &&
      MYSQL_CONFIG.user &&
      MYSQL_CONFIG.password &&
      MYSQL_CONFIG.database,
  );

async function getDbPool() {
  if (!isDbConfigured()) return null;
  if (!dbPoolPromise) {
    dbPoolPromise = (async () => {
      const pool = mysql.createPool({
        host: MYSQL_CONFIG.host,
        port: MYSQL_CONFIG.port,
        user: MYSQL_CONFIG.user,
        password: MYSQL_CONFIG.password,
        database: MYSQL_CONFIG.database,
        waitForConnections: true,
        connectionLimit: 5,
        queueLimit: 0,
      });
      await pool.query(`
        CREATE TABLE IF NOT EXISTS game_results (
          id INT AUTO_INCREMENT PRIMARY KEY,
          room_id VARCHAR(64) NOT NULL,
          winner_name VARCHAR(64) NOT NULL,
          finished_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      return pool;
    })();
  }
  return dbPoolPromise;
}

async function recordGameResult(room, winner) {
  try {
    const pool = await getDbPool();
    if (!pool) return;
    await pool.query(
      'INSERT INTO game_results (room_id, winner_name) VALUES (?, ?)',
      [room.id, winner.name],
    );
  } catch (err) {
    console.error('Failed to persist game result:', err.message);
  }
}

const baseRoomState = (id) => ({
  id,
  players: [],
  deck: [],
  discard: [],
  activeColor: null,
  currentPlayerIndex: 0,
  direction: 1,
  pendingDraw: 0,
  started: false,
  winner: null,
  statusMessage: 'Waiting for players…',
  currentTurnHasDrawn: false,
});

const getRoom = (roomId = DEFAULT_ROOM) => {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, baseRoomState(roomId));
  }
  return rooms.get(roomId);
};

const colors = ['red', 'yellow', 'green', 'blue'];
const values = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const specials = ['skip', 'reverse', 'draw2'];

const labelMap = {
  skip: 'SKIP',
  reverse: 'REV',
  draw2: '+2',
  wild: 'WILD',
  wild4: '+4',
};

function buildDeck() {
  const deck = [];
  let idCounter = 0;

  colors.forEach((color) => {
    deck.push(createCard(idCounter++, color, '0', 'number'));
    values.slice(1).forEach((value) => {
      deck.push(createCard(idCounter++, color, value, 'number'));
      deck.push(createCard(idCounter++, color, value, 'number'));
    });
    specials.forEach((special) => {
      deck.push(createCard(idCounter++, color, special, special));
      deck.push(createCard(idCounter++, color, special, special));
    });
  });

  for (let i = 0; i < 4; i += 1) {
    deck.push(createCard(idCounter++, 'wild', 'wild', 'wild'));
    deck.push(createCard(idCounter++, 'wild', 'wild4', 'wild4'));
  }

  return shuffle(deck);
}

function createCard(id, color, value, type) {
  return {
    id: `${color}-${value}-${id}`,
    color,
    value,
    type,
    label: labelMap[value] || value.toUpperCase(),
  };
}

function shuffle(cards) {
  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function drawCard(room) {
  if (room.deck.length === 0) {
    if (room.discard.length <= 1) {
      throw new Error('Deck exhausted');
    }
    const top = room.discard.pop();
    room.deck = shuffle(room.discard);
    room.discard = [top];
  }
  return room.deck.pop();
}

function startGame(room) {
  if (room.players.length < MIN_PLAYERS) {
    throw new Error('Not enough players to start.');
  }
  Object.assign(room, baseRoomState(room.id));
  room.players = room.players.map((player) => ({
    ...player,
    hand: [],
  }));
  room.deck = buildDeck();
  room.started = true;
  room.statusMessage = 'Game in progress…';

  room.players.forEach((player) => {
    for (let i = 0; i < 7; i += 1) {
      player.hand.push(drawCard(room));
    }
  });

  let firstCard;
  do {
    firstCard = drawCard(room);
    if (firstCard.type === 'wild4') {
      room.deck.unshift(firstCard);
    }
  } while (firstCard.type === 'wild4');

  room.discard.push(firstCard);
  room.activeColor = firstCard.color === 'wild' ? randomColor() : firstCard.color;
  applyOpeningEffect(room, firstCard);
}

function applyOpeningEffect(room, card) {
  switch (card.type) {
    case 'skip':
      advanceTurn(room, 2, 'Opening card skips the first player.');
      break;
    case 'reverse':
      handleReverse(room, true);
      advanceTurn(room, 1, 'Opening card reverses direction.');
      break;
    case 'draw2':
      room.pendingDraw = 2;
      advanceTurn(room, 1, 'Opening card forces a draw.');
      break;
    default:
      announceTurn(room);
      break;
  }
}

function announceTurn(room) {
  const active = room.players[room.currentPlayerIndex];
  room.statusMessage = active ? `It's ${active.name}'s turn.` : 'Waiting for players…';
  room.currentTurnHasDrawn = false;
}

function advanceTurn(room, steps = 1, message = null) {
  if (room.players.length === 0) return;
  const total = room.players.length;
  const increment = steps * room.direction;
  room.currentPlayerIndex = ((room.currentPlayerIndex + increment) % total + total) % total;
  room.currentTurnHasDrawn = false;

  if (room.pendingDraw > 0) {
    const player = room.players[room.currentPlayerIndex];
    for (let i = 0; i < room.pendingDraw; i += 1) {
      player.hand.push(drawCard(room));
    }
    room.statusMessage = `${player.name} draws ${room.pendingDraw} and loses the turn.`;
    room.pendingDraw = 0;
    room.currentPlayerIndex = ((room.currentPlayerIndex + room.direction) % total + total) % total;
  }

  if (message) {
    room.statusMessage = message;
  } else {
    announceTurn(room);
  }
}

function handleReverse(room, opening = false) {
  if (room.players.length <= 2 && !opening) {
    advanceTurn(room, 2, 'Reverse acts as skip with two players.');
  } else {
    room.direction *= -1;
  }
}

function randomColor() {
  return colors[Math.floor(Math.random() * colors.length)];
}

function canPlayCard(card, room, player) {
  if (!room.started || room.winner) return false;
  const top = room.discard[room.discard.length - 1];
  const activeColor = room.activeColor || top?.color;

  if (card.type === 'wild') return true;
  if (card.type === 'wild4') {
    return !player.hand.some(
      (c) => c.color === activeColor && c.type !== 'wild' && c.type !== 'wild4',
    );
  }

  if (!top) return true;
  return card.color === activeColor || card.value === top.value || card.type === top.type;
}

function serialize(room, viewerId) {
  const top = room.discard[room.discard.length - 1] || null;
  const viewer = room.players.find((p) => p.id === viewerId);
  return {
    roomId: room.id,
    started: room.started,
    you: viewer
      ? {
          id: viewer.id,
          name: viewer.name,
          hand: viewer.hand,
          isYourTurn: room.players[room.currentPlayerIndex]?.id === viewerId && !room.winner,
          canDraw:
            room.players[room.currentPlayerIndex]?.id === viewerId &&
            !room.winner &&
            !room.pendingDraw &&
            !room.currentTurnHasDrawn,
        }
      : null,
    players: room.players.map((player, idx) => ({
      id: player.id,
      name: player.name,
      cardCount: player.hand.length,
      isCurrent: idx === room.currentPlayerIndex && !room.winner,
      isYou: player.id === viewerId,
    })),
    discardTop: top,
    activeColor: room.activeColor,
    deckCount: room.deck.length,
    direction: room.direction,
    pendingDraw: room.pendingDraw,
    status: room.statusMessage,
    winner: room.winner,
  };
}

function emitGame(room) {
  room.players.forEach((player) => {
    const socketInstance = io.sockets.sockets.get(player.id);
    if (socketInstance) {
      socketInstance.emit('gameState', serialize(room, player.id));
    }
  });
  broadcastLobby(room);
}

function broadcastLobby(room) {
  io.to(room.id).emit('lobbyUpdate', {
    roomId: room.id,
    maxPlayers: MAX_PLAYERS,
    minPlayers: MIN_PLAYERS,
    players: room.players.map((p) => ({ name: p.name })),
    waitingFor: Math.max(0, MAX_PLAYERS - room.players.length),
    started: room.started,
  });
}

io.on('connection', (socket) => {
  socket.on('joinGame', ({ name, roomId = DEFAULT_ROOM }, callback = () => {}) => {
    const trimmed = (name || '').trim();
    if (!trimmed) {
      callback({ success: false, message: 'Name is required.' });
      return;
    }
    const room = getRoom(roomId);
    if (room.players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      callback({ success: false, message: 'Name already taken.' });
      return;
    }
    if (room.players.length >= MAX_PLAYERS) {
      callback({ success: false, message: 'Room already has 4 players.' });
      return;
    }
    socket.join(roomId);
    socket.data.roomId = roomId;
    room.players.push({
      id: socket.id,
      name: trimmed,
      hand: [],
    });
    callback({ success: true, roomId, playerId: socket.id });
    broadcastLobby(room);
    if (!room.started && room.players.length === MAX_PLAYERS) {
      startGame(room);
      emitGame(room);
    }
  });

  socket.on('playCard', ({ roomId = DEFAULT_ROOM, cardId, declaredColor }) => {
    const room = rooms.get(roomId);
    if (!room?.started || room.winner) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx === -1) return;
    if (room.players[room.currentPlayerIndex]?.id !== socket.id) {
      socket.emit('actionError', 'Not your turn.');
      return;
    }
    const player = room.players[idx];
    const cardIndex = player.hand.findIndex((card) => card.id === cardId);
    if (cardIndex === -1) {
      socket.emit('actionError', 'Card not found.');
      return;
    }
    const card = player.hand[cardIndex];
    if (!canPlayCard(card, room, player)) {
      socket.emit('actionError', 'Invalid move.');
      return;
    }
    if ((card.type === 'wild' || card.type === 'wild4') && !declaredColor) {
      socket.emit('actionError', 'Select a color for wild cards.');
      return;
    }

    player.hand.splice(cardIndex, 1);
    room.discard.push(card);
    room.activeColor = card.type === 'wild' || card.type === 'wild4' ? declaredColor : card.color;

    let message = `${player.name} plays ${card.label}.`;

    switch (card.type) {
      case 'skip':
        advanceTurn(room, 2, `${message} Next player is skipped.`);
        break;
      case 'reverse':
        handleReverse(room);
        advanceTurn(room, 1, `${message} Direction changed.`);
        break;
      case 'draw2':
        room.pendingDraw += 2;
        advanceTurn(room, 1, `${message} Next player draws 2.`);
        break;
      case 'wild4':
        room.pendingDraw += 4;
        advanceTurn(room, 1, `${message} Next player draws 4.`);
        break;
      default:
        advanceTurn(room, 1, message);
        break;
    }

    if (player.hand.length === 0) {
      room.winner = { id: player.id, name: player.name };
      room.started = false;
      room.statusMessage = `${player.name} wins the round!`;
      recordGameResult(room, player);
    }

    emitGame(room);
  });

  socket.on('drawCard', ({ roomId = DEFAULT_ROOM }) => {
    const room = rooms.get(roomId);
    if (!room?.started || room.winner) return;
    if (room.players[room.currentPlayerIndex]?.id !== socket.id) {
      socket.emit('actionError', 'Not your turn.');
      return;
    }
    if (room.pendingDraw > 0) {
      socket.emit('actionError', 'Pending draw must be resolved.');
      return;
    }
    if (room.currentTurnHasDrawn) {
      socket.emit('actionError', 'You already drew a card.');
      return;
    }
    const player = room.players.find((p) => p.id === socket.id);
    player.hand.push(drawCard(room));
    room.currentTurnHasDrawn = true;
    room.statusMessage = `${player.name} draws a card.`;
    emitGame(room);
  });

  socket.on('endTurn', ({ roomId = DEFAULT_ROOM }) => {
    const room = rooms.get(roomId);
    if (!room?.started || room.winner) return;
    if (room.players[room.currentPlayerIndex]?.id !== socket.id) {
      socket.emit('actionError', 'Not your turn.');
      return;
    }
    const player = room.players.find((p) => p.id === socket.id);
    const playable = player.hand.some((card) => canPlayCard(card, room, player));
    if (!room.currentTurnHasDrawn && playable) {
      socket.emit('actionError', 'Play or draw before ending turn.');
      return;
    }
    advanceTurn(room, 1);
    emitGame(room);
  });

  socket.on('requestStartGame', ({ roomId = DEFAULT_ROOM }) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (room.started) {
      socket.emit('actionError', 'Game already in progress.');
      return;
    }
    if (room.players.length < MIN_PLAYERS) {
      socket.emit('actionError', `Need at least ${MIN_PLAYERS} players to start.`);
      return;
    }
    startGame(room);
    emitGame(room);
  });

  socket.on('requestNewGame', ({ roomId = DEFAULT_ROOM }) => {
    const room = rooms.get(roomId);
    if (!room || !room.winner) return;
    if (room.players.length < MIN_PLAYERS) {
      socket.emit('actionError', `Need at least ${MIN_PLAYERS} players to restart.`);
      return;
    }
    startGame(room);
    emitGame(room);
  });

  socket.on('disconnect', () => {
    const { roomId } = socket.data;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx === -1) return;
    const [removed] = room.players.splice(idx, 1);
    room.started = false;
    room.winner = null;
    room.pendingDraw = 0;
    room.statusMessage = `${removed.name} disconnected. Waiting for players…`;
    broadcastLobby(room);
    emitGame(room);
    if (room.players.length === 0) {
      rooms.delete(roomId);
    }
  });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`UNO server running on port ${PORT}`);
  });
}

module.exports = {
  buildDeck,
  createCard,
  shuffle,
  baseRoomState,
  startGame,
  canPlayCard,
  colors,
  server,
};

