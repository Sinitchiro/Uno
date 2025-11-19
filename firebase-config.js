// Firebase Configuration
// TODO: Replace with your Firebase project credentials
// Get these from: https://console.firebase.google.com/
// Project Settings > General > Your apps > Firebase SDK snippet > Config

const firebaseConfig = {
    apiKey: "YOUR_API_KEY_HERE",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    databaseURL: "https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT_ID.appspot.com",
    messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
    appId: "YOUR_APP_ID"
};

// Instructions to set up Firebase:
// 1. Go to https://firebase.google.com/
// 2. Click "Get Started" and sign in with Google
// 3. Click "Add Project" and create a new project
// 4. Enable "Realtime Database" in Build > Realtime Database
// 5. Set rules to test mode (for development):
//    {
//      "rules": {
//        ".read": true,
//        ".write": true
//      }
//    }
// 6. Go to Project Settings > General > Your apps
// 7. Click Web app (</>) icon
// 8. Copy the config object and replace the values above

export default firebaseConfig;