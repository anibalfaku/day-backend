import "dotenv/config";
import Fastify from "fastify";
import { webhookRoutes } from "./routes/webhooks";

const app = Fastify({ logger: true });

app.register(webhookRoutes);

app.get("/", async () => {
  return { status: "DAY backend running" };
});

const start = async () => {
  try {
    const port = Number(process.env.PORT) || 3000;

    console.log("VERIFY TOKEN:", process.env.WHATSAPP_VERIFY_TOKEN);

    await app.listen({
      port,
      host: "0.0.0.0",
    });

    console.log(`Server running on port ${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();