// ==========================================
// Firebase Configuration
// SEMS Project Capstone
// ==========================================

const firebaseConfig = {
  apiKey: "AIzaSyDzdRVXCjrk108O4RClwkrVUBC_rbbwsvw",
  authDomain: "smes-project-capstone.firebaseapp.com",
  databaseURL: "https://smes-project-capstone-default-rtdb.firebaseio.com",
  projectId: "smes-project-capstone",
  storageBucket: "smes-project-capstone.firebasestorage.app",
  messagingSenderId: "399966401167",
  appId: "1:399966401167:web:7c1a22576adb1052da36fa",
  measurementId: "G-4LVSEY3L9E"
};

// Initialize Firebase (compat version)
firebase.initializeApp(firebaseConfig);

// Export sebagai global variables
const auth = firebase.auth();
const database = firebase.database();

console.log("✓ Firebase initialized successfully!");
console.log("✓ Auth:", auth);
console.log("✓ Database:", database);