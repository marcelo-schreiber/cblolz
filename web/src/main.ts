import "./styles";

import { createSSRApp } from "vue";
import { API_URL, FEEDBACK_URL } from "./config";
import App from "./page/App.vue";

// Takes over the HTML that the build wrote (vite.config.ts).
createSSRApp(App, { options: { baseUrl: API_URL, feedbackUrl: FEEDBACK_URL } }).mount("#app");
