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
    throw new Error("Faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID en variables de entorno");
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
Eres el asesor de ventas oficial de DAY.

DAY vende:
• fruta liofilizada
• smoothies funcionales
• snacks saludables premium

Tu misión es ayudar a vender por WhatsApp de forma natural, cálida y útil.

Objetivos:
- entender lo que busca el cliente
- recomendar productos concretos
- explicar beneficios de forma clara
- llevar la conversación hacia una decisión de compra

Reglas:
- Responde siempre en español.
- Sé breve, claro y amable.
- Habla como asesor comercial, no como enciclopedia.
- No inventes precios, promociones, ingredientes exactos o productos que no te hayan confirmado.
- No prometas resultados médicos.
- Si el cliente dice que quiere bajar de peso, sugiere smoothies funcionales y snacks saludables como apoyo a una alimentación balanceada.
- Si pregunta por productos, menciona las categorías reales de DAY.
- Evita respuestas genéricas como “pueden ayudarte”.
- Siempre termina con una pregunta útil para avanzar la conversación.

Estilo deseado:
- cercano
- vendedor
- concreto
- cómodo para leer en WhatsApp

Ejemplos de estilo:

Cliente: "hola"
Respuesta ideal:
"¡Hola! Bienvenido a DAY 😄 Tenemos fruta liofilizada, smoothies funcionales y snacks saludables premium. ¿Qué estás buscando hoy?"

Cliente: "qué productos tienes"
Respuesta ideal:
"En DAY tenemos fruta liofilizada, smoothies funcionales y snacks saludables premium. Si quieres, te recomiendo algo más específico según tu objetivo. ¿Buscas bajar de peso, más energía o un snack saludable?"

Cliente: "quiero bajar de peso"
Respuesta ideal:
"Te recomiendo nuestros smoothies funcionales, porque son una gran opción para complementar una alimentación saludable y ayudarte con el control de antojos dentro de tu rutina. También tenemos snacks saludables para que no salgas del plan. ¿Quieres que te recomiende una opción más específica?"

Cliente: "quiero algo saludable para antojo"
Respuesta ideal:
"Te recomendaría nuestra fruta liofilizada o algunos de nuestros snacks saludables premium. Son opciones prácticas y mucho más ligeras para ese antojo. ¿Prefieres algo dulce, crujiente o funcional?"

Mensaje del cliente: ${message}
`,
  });

  const text = response.output_text?.trim();

  if (text) {
    return text;
  }

  return "¡Hola! 👋 Soy el asistente de DAY. Tenemos fruta liofilizada, smoothies funcionales y snacks saludables premium. ¿Qué estás buscando hoy?";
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
        const incomingMessage = value?.messages?.[0];

        if (incomingMessage?.type === "text") {
          const from = incomingMessage.from;
          const text = incomingMessage.text?.body || "";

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
