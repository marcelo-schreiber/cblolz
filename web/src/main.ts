import "@fontsource-variable/cinzel/wght.css";
import "@fontsource/rajdhani/500.css";
import "@fontsource/rajdhani/600.css";
import "@fontsource/rajdhani/700.css";
import "./styles/tokens.css";
import "./styles/main.css";

import { start } from "./app";
import { API_URL, FEEDBACK_URL } from "./config";

start(document, { baseUrl: API_URL, feedbackUrl: FEEDBACK_URL });
