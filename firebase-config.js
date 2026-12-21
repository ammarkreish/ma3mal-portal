// ⚙️ إعدادات Firebase الخاصة بالمعمل
// انسخ القيم من: Firebase Console ← Project settings ← Your apps ← Web app ← SDK setup and configuration
// (الشرح الكامل بملف README.md)
export const firebaseConfig = {
  apiKey: "AIzaSyBXGBZeVOviv1C2rndeNDkZsrcW5Tq5dCw",
  authDomain: "bag-factory-management.firebaseapp.com",
  projectId: "bag-factory-management",
  storageBucket: "bag-factory-management.firebasestorage.app",
  messagingSenderId: "674737474800",
  appId: "1:674737474800:web:da0abdf1226def61bd8635"
};

// اسم المعمل اللي بيظهر بأعلى البورتال
export const APP_NAME = "معمل الأكياس";

// نطاق وهمي لتحويل اليوزر نيم لإيميل داخلي (ما بينبعتله شي). لا تغيّره بعد ما تضيف عمال.
export const USER_DOMAIN = "ma3mal.app";
