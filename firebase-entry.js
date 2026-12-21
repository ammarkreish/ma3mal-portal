// يُجمّع منه ملف docs/vendor/firebase.js عبر: npm run build:vendor
export { initializeApp, deleteApp } from "firebase/app";
export {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  onAuthStateChanged, updatePassword, EmailAuthProvider, reauthenticateWithCredential,
  connectAuthEmulator, setPersistence, browserLocalPersistence, inMemoryPersistence
} from "firebase/auth";
export {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, writeBatch,
  onSnapshot, query, where, orderBy, limit, collectionGroup, serverTimestamp, arrayUnion, arrayRemove, deleteField
} from "firebase/firestore";
