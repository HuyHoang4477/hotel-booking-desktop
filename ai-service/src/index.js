import { loadConfig } from "./config.js";
import { createHotelClient } from "./hotel-client.js";
import { createIntentExtractor } from "./intent.js";
import { createAssistant } from "./assistant.js";
import { createServer } from "./server.js";

const config = loadConfig();
const assistant = createAssistant({
  config, hotelClient: createHotelClient(config), extractIntent: createIntentExtractor(config),
});
const server = createServer({ config, assistant });
server.on("error", error => {
  console.error("Không thể chạy AI service (" + (error.code || "SERVER_ERROR") + ").");
  process.exitCode = 1;
});
server.listen(config.port, config.host, () => {
  console.log("LuxStay AI service listening on " + config.host + ":" + config.port);
  console.log(config.llmApiKey ? "Natural-language chat configured." : "LLM chưa cấu hình: /v1/search và /v1/faq vẫn dùng được.");
});
function shutdown() {
  const timer = setTimeout(() => { server.closeAllConnections(); process.exit(1); }, 10000);
  timer.unref();
  server.close(() => { clearTimeout(timer); process.exit(0); });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
