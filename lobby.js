import firebaseConfig from './firebase-config.js';

// Check authentication
const username = sessionStorage.getItem('unoUsername');
const userId = sessionStorage.getItem('unoUserId');

if (!username || !userId) {
    window.location.href = 'index.html';
}

// DOM elements
const usernameDisplay = document.getElementById('usernameDisplay');
const logoutBtn = document.getElementById('logoutBtn');
const roomNameInput = document.getElementById('roomName');
const maxPlayersSelect = document.getElementById('maxPlayers');
const createRoomBtn = document.getElementById('createRoomBtn');
const roomsList = document.getElementById('roomsList');

usernameDisplay.textContent = username;

let database;
let roomsRef;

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
        roomsRef = database.ref('rooms');
        
        // Listen for room updates
        roomsRef.on('value', displayRooms);
        
        console.log('Firebase connected');
    } catch (error) {
        console.error('Firebase error:', error);
        alert('Failed to connect to Firebase');
    }
}

// Event listeners
logoutBtn.addEventListener('click', handleLogout);
createRoomBtn.addEventListener('click', handleCreateRoom);

function handleLogout() {
    sessionStorage.clear();
    window.location.href = 'index.html';
}

function handleCreateRoom() {
    const roomName = roomNameInput.value.trim() || `${username}'s Room`;
    const maxPlayers = parseInt(maxPlayersSelect.value);
    
    const roomId = 'room_' + Date.now();
    const roomData = {
        id: roomId,
        name: roomName,
        host: userId,
        hostName: username,
        maxPlayers: maxPlayers,
        players: {
            [userId]: {
                id: userId,
                name: username,
                ready: false
            }
        },
        status: 'waiting', // waiting, playing, finished
        createdAt: Date.now()
    };
    
    roomsRef.child(roomId).set(roomData)
        .then(() => {
            sessionStorage.setItem('unoRoomId', roomId);
            window.location.href = 'game.html';
        })
        .catch((error) => {
            console.error('Error creating room:', error);
            alert('Failed to create room');
        });
}

function displayRooms(snapshot) {
    const rooms = snapshot.val();
    roomsList.innerHTML = '';
    
    if (!rooms) {
        roomsList.innerHTML = '<p class="no-rooms">No rooms available. Create one!</p>';
        return;
    }
    
    Object.values(rooms).forEach(room => {
        if (room.status === 'waiting') {
            const playerCount = Object.keys(room.players || {}).length;
            const isFull = playerCount >= room.maxPlayers;
            
            const roomCard = document.createElement('div');
            roomCard.className = 'room-card';
            roomCard.innerHTML = `
                <div class="room-info">
                    <h3>${room.name}</h3>
                    <div class="room-details">
                        <span>👤 ${playerCount}/${room.maxPlayers}</span>
                        <span>🎮 Host: ${room.hostName}</span>
                    </div>
                </div>
                <button class="btn-join" ${isFull ? 'disabled' : ''} data-room-id="${room.id}">
                    ${isFull ? 'Full' : 'Join'}
                </button>
            `;
            
            const joinBtn = roomCard.querySelector('.btn-join');
            if (!isFull) {
                joinBtn.addEventListener('click', () => joinRoom(room.id));
            }
            
            roomsList.appendChild(roomCard);
        }
    });
    
    if (roomsList.children.length === 0) {
        roomsList.innerHTML = '<p class="no-rooms">No rooms available. Create one!</p>';
    }
}

function joinRoom(roomId) {
    const roomRef = roomsRef.child(roomId);
    
    roomRef.once('value')
        .then((snapshot) => {
            const room = snapshot.val();
            const playerCount = Object.keys(room.players || {}).length;
            
            if (playerCount >= room.maxPlayers) {
                alert('Room is full');
                return;
            }
            
            // Add player to room
            roomRef.child('players').child(userId).set({
                id: userId,
                name: username,
                ready: false
            }).then(() => {
                sessionStorage.setItem('unoRoomId', roomId);
                window.location.href = 'game.html';
            });
        })
        .catch((error) => {
            console.error('Error joining room:', error);
            alert('Failed to join room');
        });
}

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (roomsRef) {
        roomsRef.off();
    }
});