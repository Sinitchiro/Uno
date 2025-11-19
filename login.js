import firebaseConfig from './firebase-config.js';

// Check if Firebase config is set up
const isFirebaseConfigured = firebaseConfig.apiKey !== "YOUR_API_KEY_HERE";

if (!isFirebaseConfigured) {
    alert('⚠️ Firebase not configured!\n\nPlease follow the instructions in js/firebase-config.js to set up your Firebase project.');
}

// DOM elements
const usernameInput = document.getElementById('username');
const loginBtn = document.getElementById('loginBtn');

// Load Firebase SDK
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
    if (!isFirebaseConfigured) return;
    
    try {
        firebase.initializeApp(firebaseConfig);
        console.log('Firebase initialized successfully');
    } catch (error) {
        console.error('Firebase initialization error:', error);
        alert('Failed to connect to Firebase. Please check your configuration.');
    }
}

// Event listeners
loginBtn.addEventListener('click', handleLogin);
usernameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleLogin();
});

function handleLogin() {
    const username = usernameInput.value.trim();
    
    if (!username) {
        alert('Please enter a username');
        return;
    }
    
    if (username.length < 3) {
        alert('Username must be at least 3 characters');
        return;
    }
    
    if (!isFirebaseConfigured) {
        alert('Firebase is not configured. Please set up Firebase first.');
        return;
    }
    
    // Store username in sessionStorage
    sessionStorage.setItem('unoUsername', username);
    sessionStorage.setItem('unoUserId', generateUserId());
    
    // Redirect to lobby
    window.location.href = 'lobby.html';
}

function generateUserId() {
    return 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// Check if user is already logged in
window.addEventListener('DOMContentLoaded', () => {
    const username = sessionStorage.getItem('unoUsername');
    if (username) {
        window.location.href = 'lobby.html';
    }
});