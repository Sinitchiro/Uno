import firebaseConfig from './firebase-config.js';

// Check authentication
const username = sessionStorage.getItem('unoUsername');
const userId = sessionStorage.getItem('unoUserId');
const roomId = sessionStorage.getItem('unoRoomId');

if (!username || !userId || !roomId) {
    window.location.href = 'index.html';
}

// DOM elements
const roomNameEl = document.getElementById('roomName');
const gameStatus = document.getElementById('gameStatus');
const leaveRoomBtn = document.getElementById('leaveRoomBtn');
const opponentsArea = document.getElementById('opponentsArea');
const currentPlayerInfo = document.getElementById('currentPlayerInfo');
const currentPlayerName = document.getElementById('currentPlayerName');
const directionIndicator = document.getElementById('directionIndicator');
const drawPile = document.getElementById('drawPile');
const playPile = document.getElementById('playPile');
const deckCount = document.getElementById('deckCount');
const colorPicker = document.getElementById('colorPicker');
const playerName = document.getElementById('playerName');
const playerCardCount = document.getElementById('playerCardCount');
const playerHand = document.getElementById('playerHand');
const gameOverModal = document.getElementById('gameOverModal');
const gameOverTitle = document.getElementById('gameOverTitle');
const gameOverMessage = document.getElementById('gameOverMessage');
const playAgainBtn = document.getElementById('playAgainBtn');
const backToLobbyBtn = document.getElementById('backToLobbyBtn');
const unoAnimation = document.getElementById('unoAnimation');

playerName.textContent = username;

let database;
let roomRef;
let gameRef;
let roomData = null;
let gameData = null;

// Audio
const sounds = {
    shuffle: new Audio('../shuffle.wav'),
    playCard: new Audio('../playCardNew.wav'),
    drawCard: new Audio('../drawCard.wav'),
    uno: new Audio('../uno.wav'),
    win: new Audio('../winRound.wav')
};

// Load Firebase
const script = document.createElement('script');
script.src = 'https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js';
script.onload = () => {
    const dbScript = document.createElement('script');
    dbScript.src = 'https://www.gstatic.com/firebasejs/9.22.0/firebase-database-compat.js';
    dbScript.onload = initializeFirebase;
    document.head.appendChild(dbScript);
};
document.head.appendChild(script);

function initializeFirebase() {
    try {
        firebase.initializeApp(firebaseConfig);
        database = firebase.database();
        roomRef = database.ref('rooms/' + roomId);
        gameRef = database.ref('games/' + roomId);
        
        // Listen for room updates
        roomRef.on('value', handleRoomUpdate);
        gameRef.on('value', handleGameUpdate);
        
        console.log('Game initialized');
    } catch (error) {
        console.error('Firebase error:', error);
        alert('Failed to connect to game');
    }
}

// Event listeners
leaveRoomBtn.addEventListener('click', handleLeaveRoom);
drawPile.addEventListener('click', handleDrawCard);
playAgainBtn.addEventListener('click', handlePlayAgain);
backToLobbyBtn.addEventListener('click', () => window.location.href = 'lobby.html');

// Color picker buttons
document.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('click', () => handleColorChoice(btn.dataset.color));
});

function handleRoomUpdate(snapshot) {
    roomData = snapshot.val();
    
    if (!roomData) {
        alert('Room no longer exists');
        window.location.href = 'lobby.html';
        return;
    }
    
    roomNameEl.textContent = roomData.name;
    
    const players = Object.values(roomData.players || {});
    const playerCount = players.length;
    
    // Update opponents display
    displayOpponents(players);
    
    // Check if game should start
    if (playerCount >= 2 && !gameData && roomData.host === userId) {
        initializeGame(players);
    }
    
    // Update status
    if (gameData) {
        if (gameData.status === 'playing') {
            gameStatus.textContent = `Playing - ${playerCount} players`;
        } else {
            gameStatus.textContent = 'Game Over';
        }
    } else {
        gameStatus.textContent = `Waiting for players... (${playerCount}/${roomData.maxPlayers})`;
    }
}

function handleGameUpdate(snapshot) {
    const newGameData = snapshot.val();
    
    if (!newGameData) return;
    
    gameData = newGameData;
    
    // Update game display
    updateGameDisplay();
}

function displayOpponents(players) {
    const opponents = players.filter(p => p.id !== userId);
    opponentsArea.innerHTML = '';
    
    opponents.forEach(opponent => {
        const opponentEl = document.createElement('div');
        opponentEl.className = 'opponent-player';
        if (gameData && gameData.currentPlayer === opponent.id) {
            opponentEl.classList.add('active');
        }
        
        const cardCount = gameData && gameData.hands && gameData.hands[opponent.id] 
            ? gameData.hands[opponent.id].length 
            : 7;
        
        opponentEl.innerHTML = `
            <div class="opponent-name">${opponent.name}</div>
            <div class="opponent-cards">
                ${Array(Math.min(cardCount, 10)).fill(0).map(() => 
                    '<div class="opponent-card"></div>'
                ).join('')}
            </div>
            <div class="card-count">${cardCount} cards</div>
        `;
        
        opponentsArea.appendChild(opponentEl);
    });
}

function initializeGame(players) {
    const deck = createDeck();
    shuffleArray(deck);
    
    const hands = {};
    players.forEach(player => {
        hands[player.id] = deck.splice(0, 7);
    });
    
    // Find first non-action card for play pile
    let firstCard = deck.find(card => !card.includes('wild') && !card.includes('10') && !card.includes('11') && !card.includes('12'));
    const firstCardIndex = deck.indexOf(firstCard);
    deck.splice(firstCardIndex, 1);
    
    const gameState = {
        deck: deck,
        hands: hands,
        playPile: [firstCard],
        currentPlayer: players[0].id,
        direction: 1, // 1 = clockwise, -1 = counterclockwise
        playerOrder: players.map(p => p.id),
        status: 'playing',
        lastAction: null
    };
    
    gameRef.set(gameState);
    sounds.shuffle.play().catch(() => {});
}

function updateGameDisplay() {
    if (!gameData) return;
    
    // Update current player indicator
    const currentPlayer = roomData.players[gameData.currentPlayer];
    if (currentPlayer) {
        currentPlayerName.textContent = currentPlayer.name;
        currentPlayerInfo.style.background = gameData.currentPlayer === userId 
            ? 'rgba(255, 215, 0, 0.9)' 
            : 'rgba(255, 255, 255, 0.9)';
    }
    
    // Update direction
    directionIndicator.textContent = gameData.direction === 1 ? '↻' : '↺';
    
    // Update deck count
    deckCount.textContent = gameData.deck.length;
    
    // Update play pile
    if (gameData.playPile && gameData.playPile.length > 0) {
        const topCard = gameData.playPile[gameData.playPile.length - 1];
        playPile.innerHTML = `<img src="../${topCard}" alt="Current card">`;
    }
    
    // Update player hand
    if (gameData.hands && gameData.hands[userId]) {
        const myHand = gameData.hands[userId];
        playerCardCount.textContent = `${myHand.length} cards`;
        displayPlayerHand(myHand);
        
        // Check for UNO
        if (myHand.length === 1) {
            showUnoAnimation();
        }
        
        // Check for winner
        if (myHand.length === 0) {
            endGame(userId);
        }
    }
    
    // Update opponents
    if (roomData) {
        displayOpponents(Object.values(roomData.players));
    }
}

function displayPlayerHand(hand) {
    playerHand.innerHTML = '';
    
    const isMyTurn = gameData.currentPlayer === userId;
    const topCard = gameData.playPile[gameData.playPile.length - 1];
    
    hand.forEach((card, index) => {
        const cardEl = document.createElement('img');
        cardEl.src = `../${card}`;
        cardEl.className = 'card';
        cardEl.dataset.index = index;
        
        const canPlay = isMyTurn && isCardPlayable(card, topCard);
        
        if (canPlay) {
            cardEl.classList.add('playable');
            cardEl.addEventListener('click', () => handlePlayCard(index));
        } else {
            cardEl.classList.add('disabled');
        }
        
        playerHand.appendChild(cardEl);
    });
}

function isCardPlayable(card, topCard) {
    // Extract color and value from filename
    const cardColor = card.match(/(red|blue|green|yellow)/)?.[0];
    const cardValue = card.match(/\d+/)?.[0];
    const topColor = topCard.match(/(red|blue|green|yellow)/)?.[0];
    const topValue = topCard.match(/\d+/)?.[0];
    
    // Wild cards can always be played
    if (card.includes('wild')) return true;
    
    // Match color or value
    return cardColor === topColor || cardValue === topValue;
}

function handlePlayCard(index) {
    if (gameData.currentPlayer !== userId) return;
    
    const card = gameData.hands[userId][index];
    
    // Remove card from hand
    const newHand = [...gameData.hands[userId]];
    newHand.splice(index, 1);
    
    // Add to play pile
    const newPlayPile = [...gameData.playPile, card];
    
    // Update game state
    const updates = {
        [`hands/${userId}`]: newHand,
        playPile: newPlayPile
    };
    
    // Check if it's a wild card
    if (card.includes('wild')) {
        colorPicker.classList.remove('hidden');
        // Store pending updates
        window.pendingCardUpdates = updates;
        return;
    }
    
    // Handle special cards
    handleSpecialCard(card, updates);
    
    gameRef.update(updates);
    sounds.playCard.play().catch(() => {});
}

function handleColorChoice(color) {
    colorPicker.classList.add('hidden');
    
    if (window.pendingCardUpdates) {
        handleSpecialCard(`wild_${color}`, window.pendingCardUpdates);
        gameRef.update(window.pendingCardUpdates);
        window.pendingCardUpdates = null;
    }
    
    sounds.playCard.play().catch(() => {});
}

function handleSpecialCard(card, updates) {
    const playerOrder = gameData.playerOrder;
    const currentIndex = playerOrder.indexOf(gameData.currentPlayer);
    
    // Reverse (10)
    if (card.includes('10')) {
        updates.direction = -gameData.direction;
    }
    
    // Skip (11)
    if (card.includes('11')) {
        const nextIndex = (currentIndex + gameData.direction + playerOrder.length) % playerOrder.length;
        const skipIndex = (nextIndex + gameData.direction + playerOrder.length) % playerOrder.length;
        updates.currentPlayer = playerOrder[skipIndex];
        return;
    }
    
    // Draw 2 (12) or Draw 4 (14)
    const drawCount = card.includes('12') ? 2 : card.includes('14') ? 4 : 0;
    if (drawCount > 0) {
        const nextIndex = (currentIndex + gameData.direction + playerOrder.length) % playerOrder.length;
        const nextPlayer = playerOrder[nextIndex];
        
        // Draw cards for next player
        const drawnCards = gameData.deck.slice(0, drawCount);
        const newDeck = gameData.deck.slice(drawCount);
        const nextPlayerHand = [...gameData.hands[nextPlayer], ...drawnCards];
        
        updates.deck = newDeck;
        updates[`hands/${nextPlayer}`] = nextPlayerHand;
        
        // Skip next player
        const skipIndex = (nextIndex + gameData.direction + playerOrder.length) % playerOrder.length;
        updates.currentPlayer = playerOrder[skipIndex];
        return;
    }
    
    // Move to next player
    const nextIndex = (currentIndex + gameData.direction + playerOrder.length) % playerOrder.length;
    updates.currentPlayer = playerOrder[nextIndex];
}

function handleDrawCard() {
    if (gameData.currentPlayer !== userId) return;
    if (gameData.deck.length === 0) return;
    
    const drawnCard = gameData.deck[0];
    const newDeck = gameData.deck.slice(1);
    const newHand = [...gameData.hands[userId], drawnCard];
    
    // Move to next player
    const playerOrder = gameData.playerOrder;
    const currentIndex = playerOrder.indexOf(userId);
    const nextIndex = (currentIndex + gameData.direction + playerOrder.length) % playerOrder.length;
    
    gameRef.update({
        deck: newDeck,
        [`hands/${userId}`]: newHand,
        currentPlayer: playerOrder[nextIndex]
    });
    
    sounds.drawCard.play().catch(() => {});
}

function showUnoAnimation() {
    unoAnimation.classList.remove('hidden');
    sounds.uno.play().catch(() => {});
    
    setTimeout(() => {
        unoAnimation.classList.add('hidden');
    }, 2000);
}

function endGame(winnerId) {
    gameRef.update({ status: 'finished', winner: winnerId });
    
    const winner = roomData.players[winnerId];
    gameOverTitle.textContent = winnerId === userId ? '🎉 You Won!' : '😢 Game Over';
    gameOverMessage.textContent = `${winner.name} won the game!`;
    gameOverModal.classList.remove('hidden');
    
    sounds.win.play().catch(() => {});
}

function handlePlayAgain() {
    gameOverModal.classList.add('hidden');
    
    if (roomData.host === userId) {
        const players = Object.values(roomData.players);
        initializeGame(players);
    }
}

function handleLeaveRoom() {
    // Remove player from room
    roomRef.child('players').child(userId).remove();
    
    // If host, delete room
    if (roomData.host === userId) {
        roomRef.remove();
        gameRef.remove();
    }
    
    sessionStorage.removeItem('unoRoomId');
    window.location.href = 'lobby.html';
}

// Utility functions
function createDeck() {
    const colors = ['red', 'blue', 'green', 'yellow'];
    const deck = [];
    
    colors.forEach(color => {
        // Number cards (0-9)
        for (let i = 0; i <= 9; i++) {
            deck.push(`${color}${i}.png`);
            if (i > 0) deck.push(`${color}${i}.png`); // Two of each except 0
        }
        
        // Action cards (10=reverse, 11=skip, 12=draw2)
        for (let i = 10; i <= 12; i++) {
            deck.push(`${color}${i}.png`);
            deck.push(`${color}${i}.png`);
        }
    });
    
    // Wild cards
    for (let i = 0; i < 4; i++) {
        deck.push('wild13.png');
        deck.push('wild14.png');
    }
    
    return deck;
}

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}

// Cleanup
window.addEventListener('beforeunload', () => {
    if (roomRef) roomRef.off();
    if (gameRef) gameRef.off();
});