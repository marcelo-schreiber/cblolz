import "./styles";

import { createSSRApp } from "vue";
import { API_URL, FEEDBACK_URL } from "./config";
import { locale, type Locale } from "./i18n";
import App from "./page/App.vue";

locale.value = document.documentElement.lang as Locale;
// Takes over the HTML that the build wrote (vite.config.ts).
createSSRApp(App, { options: { baseUrl: API_URL, feedbackUrl: FEEDBACK_URL } }).mount("#app");
