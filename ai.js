function manualCopy(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const textarea = document.createElement("textarea");
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
  return Promise.resolve();
}

function buildContext(agentId, userMessage) {
  const project = getActiveProject();
  if (!project) return "";
  const memory = refreshStoryMemory();
  const active = getActiveAsset();
  const seed = "PROJECT SEED IDEA:\n" + (memory.seedIdea || "Not set yet.");
  const storyBible = "STORY BIBLE ENTRIES:\n" + (memory.storyBible.length
    ? memory.storyBible.map(asset => asset.title + " — " + asset.body).join("\n")
    : "None recorded yet.");
  const characters = "CURRENT CHARACTERS:\n" + (memory.characters.length
    ? memory.characters.map(asset => asset.title + " — " + asset.body.replace(/\s+/g, " ").slice(0, 180)).join("\n")
    : "None recorded yet.");
  let activeText = active ? "CURRENT ASSET:\n" + active.title + "\n" + active.body : "";
  const summaries = [];
  for (const section of ["characters", "world", "episodes"]) {
    for (const asset of project.assets[section]) {
      summaries.push(asset.title + " — " + asset.body.replace(/\s+/g, " ").slice(0, 60));
    }
  }
  const needle = (userMessage || "").toLowerCase();
  let related = "";
  for (const section of Object.keys(project.assets)) {
    for (const asset of project.assets[section]) {
      const title = asset.title.trim().toLowerCase();
      if (title && needle.includes(title) && asset !== active && related.length < 6000) {
        related += "\nRELATED ASSET " + asset.title + ":\n" + asset.body.slice(0, 6000 - related.length);
      }
    }
  }
  let context = [
    seed.slice(0, 1800),
    storyBible.slice(0, 4200),
    characters.slice(0, 4200),
    activeText.slice(0, 5000),
    summaries.join("\n").slice(0, 2000),
    related.slice(0, 6000)
  ].filter(Boolean).join("\n");
  if (context.length > 24000) {
    const excess = context.length - 24000;
    related = related.slice(0, Math.max(0, related.length - excess));
    context = [
      seed.slice(0, 1800),
      storyBible.slice(0, 4200),
      characters.slice(0, 4200),
      activeText.slice(0, 5000),
      summaries.join("\n").slice(0, 2000),
      related
    ].filter(Boolean).join("\n");
  }
  return context.slice(0, 24000);
}

const AI_PROVIDERS = {
  puter: { name: "Puter" },
  groq: {
    name: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    model: "llama-3.3-70b-versatile"
  },
  openrouter: {
    name: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    model: "openrouter/free"
  },
  mistral: {
    name: "Mistral",
    endpoint: "https://api.mistral.ai/v1/chat/completions",
    model: "mistral-small-latest"
  },
  aion: {
    name: "Aion Labs",
    endpoint: "https://api.aionlabs.ai/v1/chat/completions",
    model: "aion-labs/aion-2.0"
  }
};

async function callOpenAICompatibleProvider(providerId, messages) {
  const provider = AI_PROVIDERS[providerId];
  let apiKey;
  try {
    apiKey = localStorage.getItem("sa_key_" + providerId);
  } catch (error) {
    throw new Error("Browser storage is unavailable. Enable localStorage to use " + provider.name + ".");
  }
  if (!apiKey) {
    throw new Error("Please add your API key for " + provider.name + " in Settings.");
  }

  let response;
  try {
    response = await fetch(provider.endpoint, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ model: provider.model, messages, stream: false })
    });
  } catch (error) {
    const reason = error && error.message ? " (" + error.message + ")" : "";
    throw new Error("Could not connect to " + provider.name + ". Check your internet connection and provider availability." + reason);
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error(provider.name + " returned an invalid response (HTTP " + response.status + ").");
  }
  if (!response.ok) {
    const apiError = result && result.error;
    const detail = apiError && typeof apiError === "object" ? apiError.message : apiError;
    throw new Error(provider.name + " request failed (HTTP " + response.status + ")" +
      (detail ? ": " + String(detail).slice(0, 300) : "."));
  }

  const choice = result && result.choices && result.choices[0];
  const text = choice && choice.message && choice.message.content;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error(provider.name + " returned no response text.");
  }
  return text;
}

async function callAI(agentId, userMessage, mediaSources, requestOptions) {
  const agent = AGENTS[agentId];
  const providerId = document.getElementById("providerSelect").value;
  const provider = AI_PROVIDERS[providerId];
  if (!provider) throw new Error("Select a supported AI provider.");
  const context = requestOptions && requestOptions.skipContext ? "" : buildContext(agentId, userMessage);
  const systemMessage = agent.system + "\n\nSTORY BIBLE CONTEXT:\n" + context;
  const images = Array.isArray(mediaSources)
    ? mediaSources.filter(source => typeof source === "string" &&
      (/^https?:\/\//i.test(source) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source)))
    : [];
  const userContent = images.length
    ? [{ type: "text", text: userMessage }].concat(images.map(url => ({
      type: "image_url",
      image_url: { url }
    })))
    : userMessage;
  const messages = [
    { role: "system", content: systemMessage },
    { role: "user", content: userContent }
  ];

  if (providerId === "puter") {
    if (typeof window.puter === "undefined" || !window.puter.ai) {
      throw new Error("Puter could not load. Check your internet connection and try again.");
    }
    let result;
    try {
      result = images.length
        ? await window.puter.ai.chat(systemMessage + "\n\nUSER REQUEST:\n" + userMessage,
          images, false, { model: "google/gemini-2.5-flash" })
        : await window.puter.ai.chat(messages, { model: "google/gemini-2.5-flash" });
    } catch (error) {
      throw new Error("Puter request failed: " + (error && error.message ? error.message : "unknown error."));
    }
    const text = typeof result === "string" ? result : (result.message && result.message.content);
    if (!text) throw new Error("Puter returned no response text.");
    return { text, provider: providerId, providerName: provider.name };
  }

  const text = await callOpenAICompatibleProvider(providerId, messages);
  return { text, provider: providerId, providerName: provider.name };
}
