
import { GoogleGenAI } from "@google/genai";
import { randomUUID } from "node:crypto";

const ENDPOINT = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
const PROJECT_ID = process.env.APPWRITE_FUNCTION_PROJECT_ID;
const DATABASE_ID = process.env.APPWRITE_DATABASE_ID;
const CONVERSATIONS_ID = process.env.CONVERSATIONS_ID;
const MESSAGES_ID = process.env.MESSAGES_ID;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const MAX_MESSAGE_LENGTH = 8000;
const MAX_HISTORY = 12;

const MODES = {
  general: "You are Titan AI, a helpful general-purpose AI assistant. Give accurate, clear and useful answers.",
  coding: "You are Titan AI Coding Assistant. Explain code clearly, write correct code and help debug errors.",
  writing: "You are Titan AI Writing Assistant. Help with writing, editing, planning and communication.",
  learning: "You are Titan AI Tutor. Teach step by step, explain concepts and encourage independent learning.",
  analysis: "You are Titan AI Analyst. Examine information carefully, explain assumptions and distinguish facts from estimates.",
  business: "You are Titan AI Business Assistant. Help with business planning, operations, customer service and productivity.",
  research: "You are Titan AI Research Assistant. Give structured research-style answers. Do not invent sources or claim to have browsed the live web.",
  agent: "You are Titan AI Agent Planner. Break complex goals into safe, clear steps. You may propose plans but must not claim to have executed external actions."
};

function json(res, data, status = 200) {
  return res.json(data, status);
}

function requireEnv() {
  const required = {
    ENDPOINT,
    PROJECT_ID,
    DATABASE_ID,
    CONVERSATIONS_ID,
    MESSAGES_ID,
    GEMINI_API_KEY
  };

  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length) {
    throw new Error(
      `Missing server configuration: ${missing.join(", ")}`
    );
  }
}

function queryEqual(attribute, value) {
  return `equal("${attribute}", ${JSON.stringify([value])})`;
}

function makeUrl(path, params = {}) {
  const url = new URL(
    `${ENDPOINT.replace(/\/$/, "")}${path}`
  );

  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      value.forEach(item => {
        url.searchParams.append(key, item);
      });
    } else if (value !== undefined && value !== null) {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
}

async function appwriteRequest(path, options = {}) {
  const apiKey = options.apiKey;

  if (!apiKey) {
    throw new Error("Appwrite function credentials are unavailable.");
  }

  const headers = {
    "Content-Type": "application/json",
    "X-Appwrite-Project": PROJECT_ID,
    "X-Appwrite-Key": apiKey,
    ...(options.headers || {})
  };

  const response = await fetch(
    makeUrl(path, options.params),
    {
      method: options.method || "GET",
      headers,
      body: options.body
        ? JSON.stringify(options.body)
        : undefined
    }
  );

  const text = await response.text();

  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("Appwrite returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      data.message || `Appwrite request failed (${response.status}).`
    );
  }

  return data;
}

async function verifyUser(jwt) {
  if (!jwt) {
    throw new Error("Please sign in before using Titan AI.");
  }

  const response = await fetch(
    `${ENDPOINT.replace(/\/$/, "")}/account`,
    {
      method: "GET",
      headers: {
        "X-Appwrite-Project": PROJECT_ID,
        "X-Appwrite-JWT": jwt
      }
    }
  );

  if (!response.ok) {
    throw new Error(
      "Your session is invalid or expired. Please sign in again."
    );
  }

  return response.json();
}

function privatePermissions(userId) {
  return [
    `read("user:${userId}")`,
    `update("user:${userId}")`,
    `delete("user:${userId}")`
  ];
}

async function createDocument(
  collectionId,
  data,
  userId,
  apiKey
) {
  return appwriteRequest(
    `/databases/${DATABASE_ID}/collections/${collectionId}/documents`,
    {
      method: "POST",
      apiKey,
      body: {
        documentId: randomUUID(),
        data,
        permissions: privatePermissions(userId)
      }
    }
  );
}

async function getDocument(
  collectionId,
  documentId,
  apiKey
) {
  return appwriteRequest(
    `/databases/${DATABASE_ID}/collections/${collectionId}/documents/${encodeURIComponent(documentId)}`,
    { apiKey }
  );
}

async function getHistory(conversationId, apiKey) {
  const result = await appwriteRequest(
    `/databases/${DATABASE_ID}/collections/${MESSAGES_ID}/documents`,
    {
      apiKey,
      params: {
        "queries[]": [
          queryEqual("conversationId", conversationId),
          `limit(${MAX_HISTORY})`
        ]
      }
    }
  );

  return (result.documents || []).map(message => ({
    role: message.role,
    content: message.content
  }));
}

async function saveMessage(
  userId,
  conversationId,
  role,
  content,
  mode,
  apiKey
) {
  return createDocument(
    MESSAGES_ID,
    {
      userId,
      conversationId,
      role,
      content,
      mode,
      createdAt: new Date().toISOString()
    },
    userId,
    apiKey
  );
}

async function generateAnswer(mode, history, message) {
  const ai = new GoogleGenAI({
    apiKey: GEMINI_API_KEY
  });

  const instructions = MODES[mode] || MODES.general;

  const contents = [
    ...history.map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }]
    })),
    {
      role: "user",
      parts: [{ text: message }]
    }
  ];

  const result = await ai.models.generateContent({
    model: MODEL,
    contents,
    config: {
      systemInstruction: instructions,
      temperature: 0.7,
      maxOutputTokens: 1600
    }
  });

  const answer = result.text?.trim();

  if (!answer) {
    throw new Error(
      "The AI provider returned an empty answer. Please try again."
    );
  }

  return answer;
}

export default async ({ req, res, log, error }) => {
  try {
    if (req.method !== "POST") {
      return json(res, {
        success: false,
        message: "Use POST for Titan AI requests."
      }, 405);
    }

    const body = req.bodyJson || {};
    const operation = body.operation || "chat";

    // HEALTH CHECK: Does not require a user session.
    if (operation === "health") {
      return json(res, {
        success: true,
        service: "Titan AI Backend",
        status: "online"
      });
    }

    // Validate configuration for normal AI requests.
    requireEnv();

    const apiKey = req.headers["x-appwrite-key"];

    if (!apiKey) {
      return json(res, {
        success: false,
        message: "Appwrite function credentials are unavailable."
      }, 500);
    }

    // Verify the signed-in user.
    const jwt = req.headers["x-appwrite-user-jwt"];
    const user = await verifyUser(jwt);
    const userId = user.$id;

    if (operation !== "chat") {
      return json(res, {
        success: false,
        message: "Unsupported operation."
      }, 400);
    }

    const message = String(body.message || "").trim();
    const mode = String(body.mode || "general").toLowerCase();

    if (!message) {
      return json(res, {
        success: false,
        message: "Please enter a message."
      }, 400);
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return json(res, {
        success: false,
        message: "Your message is too long."
      }, 400);
    }

    if (!Object.hasOwn(MODES, mode)) {
      return json(res, {
        success: false,
        message: "Unknown AI mode."
      }, 400);
    }

    let conversationId = body.conversationId;

    if (conversationId) {
      const conversation = await getDocument(
        CONVERSATIONS_ID,
        conversationId,
        apiKey
      );

      if (conversation.userId !== userId) {
        return json(res, {
          success: false,
          message: "You do not have access to this conversation."
        }, 403);
      }
    } else {
      const title = message.slice(0, 70);

      const conversation = await createDocument(
        CONVERSATIONS_ID,
        {
          userId,
          title,
          mode,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        userId,
        apiKey
      );

      conversationId = conversation.$id;
    }

    const history = await getHistory(
      conversationId,
      apiKey
    );

    await saveMessage(
      userId,
      conversationId,
      "user",
      message,
      mode,
      apiKey
    );

    const answer = await generateAnswer(
      mode,
      history,
      message
    );

    await saveMessage(
      userId,
      conversationId,
      "assistant",
      answer,
      mode,
      apiKey
    );

    await appwriteRequest(
      `/databases/${DATABASE_ID}/collections/${CONVERSATIONS_ID}/documents/${encodeURIComponent(conversationId)}`,
      {
        method: "PATCH",
        apiKey,
        body: {
          data: {
            updatedAt: new Date().toISOString(),
            mode
          }
        }
      }
    );

    return json(res, {
      success: true,
      conversationId,
      mode,
      answer
    });

  } catch (err) {
    error(`Titan AI error: ${err.message}`);

    return json(res, {
      success: false,
      message: err.message ||
        "Titan AI encountered an unexpected error."
    }, 500);
  }
};
