import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider} from 'firebase/auth';
import {getFirestore} from 'firebase/firestore';
const app=initializeApp({
 apiKey:"AIzaSyD3EwtlLTKsOmlVt8v8rH702wunEkSlFP4",
 authDomain:"trip-planner-97c1d.firebaseapp.com",
 projectId:"trip-planner-97c1d",
 storageBucket:"trip-planner-97c1d.firebasestorage.app",
 messagingSenderId:"120615906023",
 appId:"1:120615906023:web:0f5745a67a56c504621042"
});
export const auth=getAuth(app);
export const db=getFirestore(app);
export const google=new GoogleAuthProvider();
