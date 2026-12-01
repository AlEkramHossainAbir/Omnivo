import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Step 23b: the Admin console. No service worker and no web app manifest (decision 7): the console
// works only online, and nothing of it is kept on the device.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 5174, next to the ERP app's 5173: the API's ADMIN_ORIGIN in .env.example is this address, and
  // the sign-in routes answer no other (StaffOriginGuard). strictPort: on a taken port Vite would
  // quietly move to 5175, and every sign-in would then get staff_origin_refused
  server: { port: 5174, strictPort: true },
});
