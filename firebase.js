import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAnalytics, isSupported as isAnalyticsSupported } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB1Nn_X90VtgkjXhd5eQapyRfjvY0jKnqs",
  authDomain: "salary-6f9a5.firebaseapp.com",
  projectId: "salary-6f9a5",
  storageBucket: "salary-6f9a5.firebasestorage.app",
  messagingSenderId: "246798307334",
  appId: "1:246798307334:web:a7b7f7c8b5f3e44ec8b387",
  measurementId: "G-THWTV77H6F"
};

export const DEFAULT_PROFILE = Object.freeze({
  displayName: "",
  basicSalary: 0,
  fixedAllowance: 0,
  defaultDeductions: 0,
  normalOtRate: 0,
  doubleOtRate: 0,
});

export const isFirebaseConfigured = Object.values(firebaseConfig).every(
  (value) => typeof value === "string" && value.trim().length > 0 && !value.includes("PASTE_YOUR_")
);

let app = null;
let analytics = null;
let auth = null;
let db = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {
      // Analytics is optional and may be blocked in some browsers/environments.
    });
}

function assertConfigured() {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error(
      "Firebase is not configured yet. Update firebaseConfig in src/firebase.js with your project credentials."
    );
  }
}

export function mapFirebaseError(error) {
  const code = error?.code || "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password. Please try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try logging in instead.";
    case "auth/weak-password":
      return "Password should be at least 6 characters long.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection.";
    case "permission-denied":
      return "Permission denied by Firestore rules. Ensure your security rules allow access to users/{uid}.";
    case "unavailable":
      return "Cloud Firestore is temporarily unavailable. Please try again shortly.";
    default:
      return error?.message || "An unexpected error occurred. Please try again.";
  }
}

export function observeAuthState(callback) {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signUpWithEmail(email, password, displayName) {
  assertConfigured();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = (displayName || "").trim();

  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
  }

  const initialProfile = {
    ...DEFAULT_PROFILE,
    displayName: cleanName,
    email: credential.user.email || email.trim(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, "users", credential.user.uid), initialProfile, { merge: true });
  return credential.user;
}

export async function loginWithEmail(email, password) {
  assertConfigured();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function logoutUser() {
  assertConfigured();
  await signOut(auth);
}

export async function getUserProfile(uid) {
  assertConfigured();
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return { ...DEFAULT_PROFILE };
  }
  const data = snap.data();
  return {
    displayName: typeof data.displayName === "string" ? data.displayName : "",
    email: typeof data.email === "string" ? data.email : "",
    basicSalary: Number(data.basicSalary) || 0,
    fixedAllowance: Number(data.fixedAllowance) || 0,
    defaultDeductions: Number(data.defaultDeductions) || 0,
    normalOtRate: Number(data.normalOtRate) || 0,
    doubleOtRate: Number(data.doubleOtRate) || 0,
  };
}

export async function saveUserProfile(uid, profileData) {
  assertConfigured();
  const payload = {
    displayName: (profileData.displayName || "").trim(),
    basicSalary: Number(profileData.basicSalary) || 0,
    fixedAllowance: Number(profileData.fixedAllowance) || 0,
    defaultDeductions: Number(profileData.defaultDeductions) || 0,
    normalOtRate: Number(profileData.normalOtRate) || 0,
    doubleOtRate: Number(profileData.doubleOtRate) || 0,
    updatedAt: serverTimestamp(),
  };

  if (profileData.email) {
    payload.email = profileData.email;
  }

  await setDoc(doc(db, "users", uid), payload, { merge: true });

  if (auth.currentUser && payload.displayName !== (auth.currentUser.displayName || "")) {
    await updateProfile(auth.currentUser, { displayName: payload.displayName }).catch(() => {
      // Non-fatal: Firestore profile is the source of truth for app display.
    });
  }

  return payload;
}

export async function getCycleData(uid, cycleId) {
  assertConfigured();
  const ref = doc(db, "users", uid, "cycles", cycleId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return null;
  }
  return snap.data();
}

export async function saveCycleData(uid, cycleId, cycleData) {
  assertConfigured();
  const ref = doc(db, "users", uid, "cycles", cycleId);
  await setDoc(ref, {
    ...cycleData,
    cycleId,
    updatedAt: serverTimestamp(),
  });
}

export { analytics, auth, db };
