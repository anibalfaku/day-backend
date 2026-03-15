import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import axios from "axios";
import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function normalizeWhatsAppRecipient(raw: string): string {
  if (raw.startsWith("521") && raw.length === 13) {
    return "52" + raw.slice(3);
  }
  return raw;
}

async function sendWhatsAppText(to: string, body: string): Promise<void> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    throw new Error("Faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID en .env");
  }

  const normalizedTo = normalizeWhatsAppRecipient(to);

  console.log("DESTINO ORIGINAL:", to);
  console.log("DESTINO NORMALIZADO:", normalizedTo);

  await axios.post(
    `https://graph.facebook.com/v25.0/${phoneNumberId}/messages`,
    {
      messaging_product: "whatsapp",
      to: normalizedTo,
      text: { body },
    },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );
}

async function generateAIResponse(message: string): Promise<string> {
  const response = await openai.responses.create({
    model: "gpt-4.1-mini",
    input: `
Eres el asistente oficial de DAY.

DAY vende:
• fruta liofilizada
• smoothies funcionales
• snacks saludables premium

Tu trabajo es responder por WhatsApp de forma:
- amable
- breve
- útil
- natural
- clara

Reglas:
- Responde en español.
- No inventes productos, precios o promociones si no te los dicen.
- Si no sabes algo, dilo con honestidad.
- Mantén respuestas cortas, cómodas para WhatsApp.
- Intenta cerrar con una pregunta útil para seguir la conversación.

Mensaje del cliente: ${message}
`,
  });

  const text = response.output_text?.trim();

  if (text) {
    return text;
  }

  return "Hola 👋 Soy el asistente de DAY. ¿Te ayudo con productos, precios o catálogo?";
}

export async function webhookRoutes(app: FastifyInstance) {
  app.get(
    "/whatsapp/webhook",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as {
        "hub.mode"?: string;
        "hub.verify_token"?: string;
        "hub.challenge"?: string;
      };

      const mode = query["hub.mode"];
      const token = query["hub.verify_token"];
      const challenge = query["hub.challenge"];

      if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
        return reply.code(200).send(challenge);
      }

      return reply.code(403).send({ error: "Forbidden" });
    }
  );

  app.post(
    "/whatsapp/webhook",
    async (request: FastifyRequest, reply: FastifyReply) => {
      app.log.info({ body: request.body }, "WhatsApp inbound webhook received");

      try {
        const body = request.body as any;
        const value = body?.entry?.[0]?.changes?.[0]?.value;
        const message = value?.messages?.[0];

        if (message?.type === "text") {
          const from = message.from;
          const text = message.text?.body || "";

          console.log("MENSAJE RECIBIDO DE:", from);
          console.log("TEXTO:", text);
          console.log("VOY A RESPONDER A:", from);

          const aiResponse = await generateAIResponse(text);

          console.log("RESPUESTA IA:", aiResponse);

          await sendWhatsAppText(from, aiResponse);

          console.log("RESPUESTA ENVIADA");
        } else {
          console.log("NO ES MENSAJE DE TEXTO O NO HAY MENSAJE");
        }

        return reply.code(200).send({ received: true });
      } catch (error: any) {
        console.log("ERROR DETALLADO META / OPENAI:");
        console.log(
          JSON.stringify(error?.response?.data || error?.message || error, null, 2)
        );

        app.log.error(error, "Error procesando webhook de WhatsApp");

        return reply.code(200).send({ received: true });
      }
    }
  );

  app.post("/stripe/webhook", async (_request: FastifyRequest, reply: FastifyReply) => {
    return reply.code(200).send({ received: true });
  });
}