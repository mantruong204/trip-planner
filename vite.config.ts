import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{rollupOptions:{output:{manualChunks(id){if(!id.includes('/node_modules/'))return;if(id.includes('/@firebase/firestore/'))return 'firebase-firestore';if(id.includes('/@firebase/auth/'))return 'firebase-auth';if(id.includes('/leaflet/'))return 'leaflet';}}}}});
