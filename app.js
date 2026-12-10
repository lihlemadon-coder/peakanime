var appMode = "guided";
let guidedGenerating = false;

const GUIDED_STEPS = {
  1: {
    input: "guidedIdea",
    button: "generateStep1",
    agent: "worldSmith",
    section: "storyBible",
    title: "Core Idea",
    instruction: "Expand this core story idea into a compelling story foundation with a premise, setting, tone, and key story questions:\n"
  },
  2: {
    input: "guidedCharacter",
    button: "generateStep2",
    agent: "characterForge",
    section: "characters",
    title: "Main Character",
    instruction: "Develop this idea for the main character into a vivid character profile with a want, need, flaw, wound, voice, and story arc:\n"
  },
  3: {
    input: "guidedConflict",
    button: "generateStep3",
    agent: "plotArchitect",
    section: "storyBible",
    title: "Main Conflict",
    instruction: "Expand this main conflict into a dramatic central story engine with opposing forces, escalating stakes, and consequences:\n"
  }
};

function readModePreference() {
  try {
    return localStorage.getItem("sa_mode") === "pro" ? "pro" : "guided";
  } catch (error) {
    return "guided";
  }
}

function setAppMode(mode, persist) {
  appMode = mode === "pro" ? "pro" : "guided";
  document.body.dataset.mode = appMode;
  document.getElementById("appShell").setAttribute("aria-hidden", String(appMode !== "pro"));
  document.getElementById("guidedApp").hidden = appMode !== "guided";
  document.getElementById("guidedModeBtn").setAttribute("aria-pressed", String(appMode === "guided"));
  document.getElementById("proModeBtn").setAttribute("aria-pressed", String(appMode === "pro"));
  if (persist) {
    try {
      localStorage.setItem("sa_mode", appMode);
    } catch (error) {
      setStatus("Error saving mode preference");
    }
  }
}

function updateMemoryStatus() {
  const memory = refreshStoryMemory();
  setStatus("Memory Loaded: " + memory.characters.length + " characters, " +
    memory.storyBible.length + " story bible entries.");
}

function initializeProviderPreference() {
  const select = document.getElementById("providerSelect");
  let providerId = "puter";
  try {
    const savedProvider = localStorage.getItem("sa_provider");
    if (savedProvider && AI_PROVIDERS[savedProvider]) providerId = savedProvider;
    else localStorage.setItem("sa_provider", providerId);
  } catch (error) {
    setStatus("Error loading provider preference");
  }
  select.value = providerId;
  select.addEventListener("change", () => {
    try {
      localStorage.setItem("sa_provider", select.value);
      setStatus("AI Provider set to " + AI_PROVIDERS[select.value].name + ".");
    } catch (error) {
      setStatus("Error saving provider preference");
    }
  });
}

function providerKeyFields() {
  return Array.from(document.querySelectorAll("[data-key-provider]"));
}

function clearProviderKeyFields() {
  for (const input of providerKeyFields()) input.value = "";
}

function showGuidedStep(step) {
  for (let index = 1; index <= 3; index++) {
    const section = document.getElementById("guidedStep" + index);
    section.classList.remove("active");
    section.hidden = index !== step;
    const progress = document.querySelector('[data-progress-step="' + index + '"]');
    progress.classList.toggle("active", index === step);
    progress.classList.toggle("done", index < step);
  }
  document.getElementById("guidedComplete").hidden = true;
  requestAnimationFrame(() => document.getElementById("guidedStep" + step).classList.add("active"));
}

function addGuidedTurn(label, text) {
  const turn = document.createElement("article");
  turn.className = "guided-turn";
  const heading = document.createElement("span");
  heading.className = "guided-turn-label";
  heading.textContent = label;
  const body = document.createElement("p");
  body.className = "guided-turn-text";
  body.textContent = text;
  turn.append(heading, body);
  document.getElementById("guidedHistory").appendChild(turn);
}

function saveGuidedAnswer(step, original, expanded, providerName) {
  const config = GUIDED_STEPS[step];
  const project = getActiveProject();
  const content = expanded.trim();
  if (!project || !content) {
    setStatus("Error: no generated response to save");
    return;
  }
  if (step === 1) project.seedIdea = original.trim();
  let asset = project.assets[config.section].find(item => item.title === config.title);
  if (!asset) asset = addAsset(config.section, config.title);
  asset.body = content;
  asset.updatedAt = new Date().toISOString();
  saveState();
  addGuidedTurn("Your idea", original.trim());
  addGuidedTurn("Story Architect", content);
  renderAll();

  if (step < 3) {
    showGuidedStep(step + 1);
    setStatus("Answered via " + providerName + " — saved. Continue with the next question.");
  } else {
    for (let index = 1; index <= 3; index++) {
      document.getElementById("guidedStep" + index).hidden = true;
      document.querySelector('[data-progress-step="' + index + '"]').classList.add("done");
    }
    document.getElementById("guidedComplete").hidden = false;
    setStatus("Answered via " + providerName + " — story universe saved.");
  }
}

async function generateGuidedStep(step) {
  if (guidedGenerating) return;
  const config = GUIDED_STEPS[step];
  const input = document.getElementById(config.input);
  const original = input.value.trim();
  const button = document.getElementById(config.button);
  if (!original) {
    setStatus("Add an answer before generating.");
    input.focus();
    return;
  }
  guidedGenerating = true;
  button.disabled = true;
  button.textContent = "Generating...";
  setStatus("Thinking...");
  if (step === 1) {
    const project = getActiveProject();
    project.seedIdea = original;
    saveState();
  }
  try {
    const result = await callAI(config.agent, config.instruction + original);
    saveGuidedAnswer(step, original, result.text, result.providerName);
  } catch (error) {
    setStatus(error.message || "Error: guided generation failed");
  } finally {
    guidedGenerating = false;
    button.disabled = false;
    button.textContent = step === 1 ? "Generate story foundation" :
      step === 2 ? "Generate character profile" : "Generate main conflict";
  }
}

function enterProWorkspace() {
  const project = getActiveProject();
  if (!project) return;
  let storyBibleAsset = project.assets.storyBible[0];
  if (!storyBibleAsset) storyBibleAsset = addAsset("storyBible", "Story Bible");
  state.activeAssetId = storyBibleAsset.id;
  saveState();
  renderAll();
  setAppMode("pro", true);
  setStatus("Workspace ready.");
}

function promptForProject() {
  const title = prompt("Project title:");
  if (!title) return;
  createProject(title.trim());
  renderAll();
  updateMemoryStatus();
}

function wireEvents() {
  document.getElementById("newProjectBtn").addEventListener("click", promptForProject);
  document.getElementById("projectSelect").addEventListener("change", event => {
    state.activeProjectId = event.target.value;
    state.activeAssetId = null;
    saveState();
    renderAll();
    updateMemoryStatus();
  });
  document.getElementById("deleteProjectBtn").addEventListener("click", () => {
    const project = getActiveProject();
    if (project && confirm("Delete project \"" + project.title + "\"?")) {
      deleteActiveProject();
      renderAll();
      updateMemoryStatus();
    }
  });
  document.getElementById("seedIdea").addEventListener("input", event => {
    const project = getActiveProject();
    if (!project) return;
    project.seedIdea = event.target.value;
    scheduleSave();
  });

  document.getElementById("assetTitle").addEventListener("input", event => {
    const asset = getActiveAsset();
    if (!asset) return;
    asset.title = event.target.value;
    asset.updatedAt = new Date().toISOString();
    scheduleSave();
    renderAssetTree();
  });
  document.getElementById("assetBody").addEventListener("input", event => {
    const asset = getActiveAsset();
    if (!asset) return;
    asset.body = event.target.value;
    asset.updatedAt = new Date().toISOString();
    scheduleSave();
  });
  document.getElementById("deleteAssetBtn").addEventListener("click", () => {
    const asset = getActiveAsset();
    if (asset && confirm("Delete \"" + asset.title + "\"?")) {
      deleteAsset(asset.id);
      renderAll();
      setStatus("Saved");
    }
  });
  document.getElementById("downloadMdBtn").addEventListener("click", () => {
    const asset = getActiveAsset();
    if (asset) {
      downloadFile(slug(asset.title) + ".md", asset.body, "text/markdown");
      setStatus("Saved");
    }
  });
  document.getElementById("mapBtn").addEventListener("click", toggleRelationshipMap);
  document.getElementById("relBtn").addEventListener("click", insertRelationshipPrefix);
  document.getElementById("formatChatLogBtn").addEventListener("click", renderChatLogPreview);
  document.getElementById("guidedModeBtn").addEventListener("click", () => setAppMode("guided", true));
  document.getElementById("proModeBtn").addEventListener("click", () => setAppMode("pro", true));
  document.getElementById("generateStep1").addEventListener("click", () => generateGuidedStep(1));
  document.getElementById("generateStep2").addEventListener("click", () => generateGuidedStep(2));
  document.getElementById("generateStep3").addEventListener("click", () => generateGuidedStep(3));
  document.getElementById("enterProBtn").addEventListener("click", enterProWorkspace);
  document.getElementById("downloadJsonBtn").addEventListener("click", exportProjectJson);
  document.getElementById("importJsonInput").addEventListener("change", event => {
    importProjectJson(event.target.files[0]);
    event.target.value = "";
  });

  document.getElementById("agentSelect").addEventListener("change", event => {
    selectedAgentId = event.target.value;
  });
  document.getElementById("providerSettingsBtn").addEventListener("click", () => {
    try {
      for (const input of providerKeyFields()) {
        input.value = localStorage.getItem("sa_key_" + input.dataset.keyProvider) || "";
      }
    } catch (error) {
      setStatus("Error loading provider API keys");
      return;
    }
    document.getElementById("settingsDialog").showModal();
  });
  document.getElementById("cancelProviderSettingsBtn").addEventListener("click", () => {
    document.getElementById("settingsDialog").close();
  });
  document.getElementById("settingsDialog").addEventListener("close", clearProviderKeyFields);
  document.getElementById("saveProviderSettingsBtn").addEventListener("click", () => {
    try {
      for (const input of providerKeyFields()) {
        const storageKey = "sa_key_" + input.dataset.keyProvider;
        const value = input.value.trim();
        if (value) localStorage.setItem(storageKey, value);
        else localStorage.removeItem(storageKey);
      }
      document.getElementById("settingsDialog").close();
      setStatus("Provider API keys saved in this browser.");
    } catch (error) {
      setStatus("Error saving provider API keys");
    }
  });
  document.getElementById("sendBtn").addEventListener("click", sendChat);
  document.getElementById("useExamplePrompt").addEventListener("click", () => {
    const input = document.getElementById("chatInput");
    input.value = "Draft a clever villain who is secretly protecting the city.";
    input.focus();
  });
  document.getElementById("chatInput").addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") sendChat();
  });
  document.getElementById("copyPromptBtn").addEventListener("click", async () => {
    const message = document.getElementById("chatInput").value.trim();
    if (!message) return;
    const agent = AGENTS[selectedAgentId];
    const prompt = agent.system + "\n\nSTORY BIBLE CONTEXT:\n" + buildContext(selectedAgentId, message) +
      "\n\nUSER:\n" + message;
    await manualCopy(prompt);
    setStatus("Prompt copied");
  });
}

function bootApp() {
  loadState();
  wireEvents();
  initializeProviderPreference();
  renderAll();
  setAppMode(readModePreference(), false);
  document.getElementById("guidedIdea").value = getActiveProject().seedIdea || "";
  updateMemoryStatus();
  const overlay = document.getElementById("bootOverlay");
  setTimeout(() => overlay.remove(), 1000);
}

bootApp();
