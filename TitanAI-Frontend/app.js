
/* =========================================================
   TITAN AI — MAIN APPLICATION
   File: TitanAI-Frontend/app.js
   ========================================================= */

/* -------------------- CONFIGURATION -------------------- */

const TITAN_CONFIG = {
  endpoint: "https://nyc.cloud.appwrite.io/v1",
  projectId: "6b2158a10017e50690fd",
  functionId: "6b222fdd00056755482b"
};

/* -------------------- APPWRITE -------------------- */

const client = new Appwrite.Client()
  .setEndpoint(TITAN_CONFIG.endpoint)
  .setProject(TITAN_CONFIG.projectId);

const account = new Appwrite.Account(client);
const functions = new Appwrite.Functions(client);

/* -------------------- APPLICATION STATE -------------------- */

const state = {
  user: null,
  authMode: "login",
  mode: "general",
  conversationId: null,
  conversations: [],
  webSearch: false,
  sending: false
};

const modes = {
  general: "General",
  coding: "Coding",
  writing: "Writing",
  learning: "Learning",
  analysis: "Analysis",
  business: "Business",
  research: "Research",
  agent: "Agent"
};

/* -------------------- ELEMENT REFERENCES -------------------- */

const $ = (id) => document.getElementById(id);

const elements = {
  sidebar: $("sidebar"),
  sidebarOpen: $("sidebarOpen"),
  sidebarClose: $("sidebarClose"),
  sidebarOverlay: $("sidebarOverlay"),

  brandHome: $("brandHome"),
  newChatButton: $("newChatButton"),
  searchButton: $("searchButton"),
  agentsButton: $("agentsButton"),

  conversationList: $("conversationList"),

  upgradeButton: $("upgradeButton"),
  settingsButton: $("settingsButton"),
  accountButton: $("accountButton"),
  userAvatar: $("userAvatar"),
  userName: $("userName"),
  userPlan: $("userPlan"),

  modelButton: $("modelButton"),
  modelMenu: $("modelMenu"),
  currentModel: $("currentModel"),
  composerMode: $("composerMode"),

  welcomeScreen: $("welcomeScreen"),
  messagesContainer: $("messagesContainer"),
  typingIndicator: $("typingIndicator"),

  messageInput: $("messageInput"),
  sendButton: $("sendButton"),
  attachButton: $("attachButton"),
  webButton: $("webButton"),
  toolsButton: $("toolsButton"),

  authModal: $("authModal"),
  authForm: $("authForm"),
  authTitle: $("authTitle"),
  authDescription: $("authDescription"),
  authName: $("authName"),
  authNameLabel: $("authNameLabel"),
  authEmail: $("authEmail"),
  authPassword: $("authPassword"),
  authSubmit: $("authSubmit"),
  authSwitchText: $("authSwitchText"),
  switchAuthMode: $("switchAuthMode"),
  authMessage: $("authMessage"),
  closeAuthModal: $("closeAuthModal"),

  toast: $("toast")
};

/* -------------------- UTILITIES -------------------- */

function showToast(message, duration = 3000) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");

  clearTimeout(showToast.timeout);

  showToast.timeout = setTimeout(() => {
    elements.toast.classList.remove("show");
  }, duration);
}

function createId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return "titan-" + Date.now() + "-" +
    Math.random().toString(36).slice(2);
}

function formatDate(date) {
  return new Date(date).toLocaleString();
}

function scrollToBottom() {
  elements.chatContent.scrollTop =
    elements.chatContent.scrollHeight;

  window.scrollTo({
    top: document.body.scrollHeight,
    behavior: "smooth"
  });
}

/* -------------------- SIDEBAR -------------------- */

function openSidebar() {
  elements.sidebar.classList.add("open");
  elements.sidebarOverlay.classList.add("active");
}

function closeSidebar() {
  elements.sidebar.classList.remove("open");
  elements.sidebarOverlay.classList.remove("active");
}

elements.sidebarOpen.addEventListener("click", openSidebar);
elements.sidebarClose.addEventListener("click", closeSidebar);
elements.sidebarOverlay.addEventListener("click", closeSidebar);

/* -------------------- MODEL SELECTION -------------------- */

function toggleModelMenu() {
  elements.modelMenu.hidden = !elements.modelMenu.hidden;
}

elements.modelButton.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleModelMenu();
});

document.querySelectorAll(".model-option").forEach((button) => {
  button.addEventListener("click", () => {
    const selectedMode = button.dataset.mode;

    if (!modes[selectedMode]) return;

    state.mode = selectedMode;

    document.querySelectorAll(".model-option").forEach((option) => {
      option.classList.toggle("active", option === button);
    });

    elements.currentModel.textContent = modes[selectedMode];
    elements.composerMode.textContent = modes[selectedMode];

    elements.modelMenu.hidden = true;

    showToast(modes[selectedMode] + " mode selected.");
  });
});

document.addEventListener("click", (event) => {
  if (
    !elements.modelMenu.contains(event.target) &&
    !elements.modelButton.contains(event.target)
  ) {
    elements.modelMenu.hidden = true;
  }
});

/* -------------------- CHAT INTERFACE -------------------- */

function startNewChat() {
  state.conversationId = null;

  elements.messagesContainer.innerHTML = "";
  elements.messagesContainer.hidden = true;

  elements.welcomeScreen.hidden = false;
  elements.messageInput.value = "";

  elements.messageInput.focus();

  document.querySelectorAll(".conversation-item").forEach((item) => {
    item.classList.remove("active");
  });

  closeSidebar();
}

elements.newChatButton.addEventListener("click", startNewChat);
elements.brandHome.addEventListener("click", (event) => {
  event.preventDefault();
  startNewChat();
});

function addMessage(role, content) {
  elements.welcomeScreen.hidden = true;
  elements.messagesContainer.hidden = false;

  const message = document.createElement("div");

  message.className = "message message-" + role;

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "user" ? "U" : "T";

  const body = document.createElement("div");
  body.className = "message-body";

  const heading = document.createElement("div");
  heading.className = "message-role";
  heading.textContent = role === "user" ? "You" : "Titan AI";

  const text = document.createElement("div");
  text.className = "message-content";

  // textContent prevents user or AI text from being interpreted as HTML.
  text.textContent = content;

  body.appendChild(heading);
  body.appendChild(text);

  message.appendChild(avatar);
  message.appendChild(body);

  elements.messagesContainer.appendChild(message);

  scrollToBottom();

  return message;
}

/* -------------------- CONVERSATION HISTORY -------------------- */

function saveConversation(title) {
  if (!state.conversationId) {
    state.conversationId = createId();

    state.conversations.unshift({
      id: state.conversationId,
      title: title.slice(0, 55),
      createdAt: new Date().toISOString()
    });

    renderConversations();
  }
}

function renderConversations(filter = "") {
  elements.conversationList.innerHTML = "";

  const filtered = state.conversations.filter((conversation) =>
    conversation.title.toLowerCase().includes(filter.toLowerCase())
  );

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = filter
      ? "No matching conversations."
      : "Your conversations will appear here.";

    elements.conversationList.appendChild(empty);
    return;
  }

  filtered.forEach((conversation) => {
    const button = document.createElement("button");

    button.className = "conversation-item";
    button.textContent = conversation.title;
    button.dataset.id = conversation.id;

    button.addEventListener("click", () => {
      showToast(
        "Conversation history is currently stored in this session. Persistent history is the next backend connection."
      );
      closeSidebar();
    });

    elements.conversationList.appendChild(button);
  });
}

elements.searchButton.addEventListener("click", () => {
  const search = prompt("Search your conversations:");

  if (search === null) return;

  renderConversations(search.trim());
});

elements.agentsButton.addEventListener("click", () => {
  showToast("Specialized autonomous agents are coming next.");
});

elements.upgradeButton.addEventListener("click", () => {
  showToast("Titan AI plans and subscriptions are coming soon.");
});

elements.settingsButton.addEventListener("click", () => {
  showToast("Settings are being prepared.");
});

/* -------------------- WELCOME SUGGESTIONS -------------------- */

document.querySelectorAll(".suggestion-card").forEach((card) => {
  card.addEventListener("click", () => {
    elements.messageInput.value = card.dataset.prompt || "";
    elements.messageInput.focus();
    autoResizeInput();
  });
});

/* -------------------- MESSAGE INPUT -------------------- */

function autoResizeInput() {
  elements.messageInput.style.height = "auto";

  elements.messageInput.style.height =
    Math.min(elements.messageInput.scrollHeight, 200) + "px";
}

elements.messageInput.addEventListener("input", autoResizeInput);

elements.messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

elements.sendButton.addEventListener("click", sendMessage);

/* -------------------- SEARCH MODE -------------------- */

elements.webButton.addEventListener("click", () => {
  state.webSearch = !state.webSearch;

  elements.webButton.classList.toggle(
    "active",
    state.webSearch
  );

  showToast(
    state.webSearch
      ? "Search preference enabled."
      : "Search preference disabled."
  );
});

/* -------------------- ATTACHMENTS AND TOOLS -------------------- */

elements.attachButton.addEventListener("click", () => {
  showToast("File uploads are not connected yet.");
});

elements.toolsButton.addEventListener("click", () => {
  showToast("Additional tools will be added as they are implemented.");
});

/* -------------------- LOADING INDICATOR -------------------- */

function showTyping(show) {
  elements.typingIndicator.hidden = !show;
  scrollToBottom();
}

/* -------------------- TITAN AI BACKEND -------------------- */

async function requestTitanAI(prompt) {
  if (!state.user) {
    throw new Error("Please sign in before using Titan AI.");
  }

  // Create a fresh Appwrite user JWT for this request.
  const jwtResponse = await account.createJWT();

  const requestBody = {
    operation: "chat",
    prompt: prompt,
    message: prompt,
    mode: state.mode,
    conversationId: state.conversationId,
    webSearch: state.webSearch
  };

  const execution = await functions.createExecution(
    TITAN_CONFIG.functionId,
    JSON.stringify(requestBody),
    false,
    "/",
    "POST",
    {
      "X-Appwrite-User-JWT": jwtResponse.jwt
    }
  );

  let result;

  try {
    result = JSON.parse(execution.responseBody || "{}");
  } catch {
    throw new Error(
      "Titan AI returned an invalid response. Please try again."
    );
  }

  if (execution.status === "failed" || result.success === false) {
    throw new Error(
      result.message || "Titan AI could not complete your request."
    );
  }

  if (result.success === false) {
    throw new Error(result.message || "The request failed.");
  }

  const response =
    result.reply ||
    result.response ||
    result.text ||
    result.content ||
    result.data?.reply ||
    result.data?.response ||
    result.data?.content;

  if (typeof response !== "string" || !response.trim()) {
    throw new Error(
      "The backend did not return an AI response. Check the Function response format."
    );
  }

  if (result.conversationId) {
    state.conversationId = result.conversationId;
  }

  return response.trim();
}

/* -------------------- SEND MESSAGE -------------------- */

async function sendMessage() {
  const prompt = elements.messageInput.value.trim();

  if (!prompt || state.sending) return;

  if (!state.user) {
    openAuthModal("login");
    showToast("Sign in to start chatting with Titan AI.");
    return;
  }

  state.sending = true;
  elements.sendButton.disabled = true;

  addMessage("user", prompt);

  saveConversation(prompt);

  elements.messageInput.value = "";
  autoResizeInput();

  showTyping(true);

  try {
    const answer = await requestTitanAI(prompt);

    showTyping(false);
    addMessage("assistant", answer);

  } catch (error) {
    showTyping(false);

    addMessage(
      "assistant",
      "I couldn't complete that request.\n\n" +
      (error.message || "Please try again.")
    );

    console.error("Titan AI error:", error);
    showToast(error.message || "Something went wrong.");

  } finally {
    state.sending = false;
    elements.sendButton.disabled = false;
    elements.messageInput.focus();
  }
}

/* -------------------- AUTHENTICATION MODAL -------------------- */

function openAuthModal(mode = "login") {
  state.authMode = mode;

  updateAuthModal();

  elements.authModal.hidden = false;
  elements.authMessage.textContent = "";
}

function closeAuthModal() {
  elements.authModal.hidden = true;
  elements.authMessage.textContent = "";
}

function updateAuthModal() {
  const isSignup = state.authMode === "signup";

  elements.authTitle.textContent = isSignup
    ? "Create your Titan AI account"
    : "Welcome to Titan AI";

  elements.authDescription.textContent = isSignup
    ? "Create an account to access your intelligent workspace."
    : "Sign in to continue to your intelligent workspace.";

  elements.authName.hidden = !isSignup;
  elements.authNameLabel.hidden = !isSignup;

  elements.authName.required = isSignup;

  elements.authPassword.autocomplete = isSignup
    ? "new-password"
    : "current-password";

  elements.authSubmit.textContent = isSignup
    ? "Create account"
    : "Sign in";

  elements.authSwitchText.textContent = isSignup
    ? "Already have an account?"
    : "Don't have an account?";

  elements.switchAuthMode.textContent = isSignup
    ? "Sign in"
    : "Create account";
}

elements.accountButton.addEventListener("click", async () => {
  if (state.user) {
    const shouldSignOut = confirm("Do you want to sign out?");

    if (shouldSignOut) {
      await signOut();
    }
  } else {
    openAuthModal("login");
  }
});

elements.closeAuthModal.addEventListener("click", closeAuthModal);

elements.authModal.addEventListener("click", (event) => {
  if (event.target === elements.authModal) {
    closeAuthModal();
  }
});

elements.switchAuthMode.addEventListener("click", () => {
  state.authMode =
    state.authMode === "login" ? "signup" : "login";

  updateAuthModal();
  elements.authMessage.textContent = "";
});

/* -------------------- SIGN IN / SIGN UP -------------------- */

elements.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = elements.authEmail.value.trim();
  const password = elements.authPassword.value;
  const name = elements.authName.value.trim();

  const isSignup = state.authMode === "signup";

  elements.authSubmit.disabled = true;
  elements.authSubmit.textContent = isSignup
    ? "Creating account..."
    : "Signing in...";

  elements.authMessage.textContent = "";

  try {
    if (isSignup) {
      if (!name) {
        throw new Error("Please enter your full name.");
      }

      await account.create(
        createId(),
        email,
        password,
        name
      );
    }

    await account.createEmailPasswordSession(email, password);

    state.user = await account.get();

    updateUserInterface();

    closeAuthModal();

    showToast(
      isSignup
        ? "Your Titan AI account is ready."
        : "Welcome back to Titan AI."
    );

  } catch (error) {
    console.error("Authentication error:", error);

    elements.authMessage.textContent =
      error.message || "Authentication failed.";

  } finally {
    elements.authSubmit.disabled = false;
    updateAuthModal();
  }
});

/* -------------------- USER INTERFACE -------------------- */

function updateUserInterface() {
  if (!state.user) return;

  const name = state.user.name || state.user.email || "Titan User";

  elements.userName.textContent = name;
  elements.userAvatar.textContent = name.charAt(0).toUpperCase();
  elements.userPlan.textContent = "Free plan";
}

/* -------------------- SIGN OUT -------------------- */

async function signOut() {
  try {
    await account.deleteSession("current");

    state.user = null;
    state.conversations = [];

    renderConversations();
    startNewChat();

    elements.userName.textContent = "Guest User";
    elements.userAvatar.textContent = "T";
    elements.userPlan.textContent = "Free plan";

    showToast("You have signed out.");

  } catch (error) {
    console.error("Sign out error:", error);
    showToast("Unable to sign out. Please try again.");
  }
}

/* -------------------- RESTORE EXISTING SESSION -------------------- */

async function restoreSession() {
  try {
    state.user = await account.get();
    updateUserInterface();

  } catch {
    state.user = null;

    elements.userName.textContent = "Guest User";
    elements.userAvatar.textContent = "T";
    elements.userPlan.textContent = "Free plan";
  }
}

/* -------------------- MOBILE BRAND -------------------- */

$("mobileBrand").addEventListener("click", () => {
  elements.modelMenu.hidden = !elements.modelMenu.hidden;
});

/* -------------------- INITIALIZE TITAN AI -------------------- */

async function initializeTitanAI() {
  renderConversations();

  elements.currentModel.textContent = modes[state.mode];
  elements.composerMode.textContent = modes[state.mode];

  await restoreSession();

  console.log("Titan AI interface initialized.");
}

initializeTitanAI();
