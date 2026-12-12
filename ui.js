const SECTION_NAMES = {
  storyBible: "Story Bible",
  world: "World",
  characters: "Characters",
  episodes: "Episodes",
  scenePackets: "Scene Packets",
  storyboards: "Storyboards",
  fights: "Fights",
  chatLogs: "Chat Logs"
};

let saveTimer = null;
let selectedAgentId = "characterForge";
const chatMessages = [];
let chatProjectId = null;
let automationMode = "auto";
let chatThinking = false;
let clanGenerating = false;
let storyboardGenerating = false;
let regenerationGenerating = false;
let projectReviewGenerating = false;
let latestProjectReview = null;
const imageGenerating = new Set();

const AGENT_OUTPUT_SECTIONS = {
  worldSmith: "world",
  characterForge: "characters",
  plotArchitect: "episodes",
  scriptWriter: "episodes",
  fightChoreographer: "fights"
};

const AGENT_OUTPUT_LABELS = {
  worldSmith: "World Notes",
  characterForge: "Character Profile",
  plotArchitect: "Episode Outline",
  scriptWriter: "Episode Screenplay",
  fightChoreographer: "Fight Choreography"
};

function setWorkspacePanel(panel) {
  const allowedPanels = ["library", "editor", "assistant"];
  if (!allowedPanels.includes(panel)) return;
  const shell = document.getElementById("appShell");
  shell.dataset.workspacePanel = panel;
  for (const button of document.querySelectorAll("[data-workspace-panel]")) {
    button.setAttribute("aria-pressed", String(button.dataset.workspacePanel === panel));
  }
}

function setStatus(message, type) {
  const bar = document.getElementById("statusBar");
  const guidedStatus = document.getElementById("guidedStatus");
  const quickCreateStatus = document.getElementById("quickCreateStatus");
  const indicator = document.getElementById("systemIndicator");
  const statusLabel = document.getElementById("systemStatusLabel");
  const isError = type === "error" || /^Error\b/.test(message);
  if (bar) bar.textContent = message;
  if (guidedStatus) guidedStatus.textContent = message;
  if (quickCreateStatus) quickCreateStatus.textContent = message;
  if (bar) bar.classList.toggle("error", isError);
  if (guidedStatus) guidedStatus.classList.toggle("error", isError);
  if (quickCreateStatus) quickCreateStatus.classList.toggle("error", isError);
  if (indicator && statusLabel) {
    const thinking = message === "Thinking..." || message === "Thinking";
    indicator.classList.toggle("thinking", thinking);
    indicator.classList.toggle("error", isError);
    indicator.classList.toggle("ready", !thinking && !isError);
    statusLabel.textContent = thinking ? "Thinking..." : isError ? "Needs attention" : "System Ready";
  }
}

function friendlyErrorMessage(error, feature) {
  const message = error && typeof error.message === "string" ? error.message : "";
  const code = error && (error.errorCode || error.code);
  const missingKey = message.match(/Please add your API key for (.+) in Settings/i);
  if (missingKey) return "Add your " + missingKey[1] + " API key in Settings, then try again.";
  if (code === "moderation_flagged") return "Puter could not use that image prompt. Try a different visual description.";
  if (code === "insufficient_funds") return "Puter needs available image-generation usage before it can draw this panel.";
  if (/HTTP 401|HTTP 403/i.test(message)) return "The selected provider rejected its credentials. Check Settings and try again.";
  if (/HTTP 429/i.test(message)) return "The selected provider is busy. Wait a little, then try again.";
  if (/Puter could not load|Puter is unavailable/i.test(message)) return "Puter did not load. Check your internet connection and try again.";
  if (/expected format|valid JSON|six panels/i.test(message)) return "The AI reply was incomplete. Try generating again with a more specific request.";
  if (feature === "guided") return "The starting story universe could not be completed. Check your AI provider and try again.";
  if (feature === "quickCreate") return "Quick Create stopped before finishing. Your completed steps have been saved; check your provider and try again.";
  if (feature === "sync") return "The script is ready, but its character and world notes could not be synced. You can add them with Character Forge and World Smith.";
  if (feature === "review") return "The project review could not be completed. Check your AI provider and try again.";
  if (feature === "image") return "Puter could not draw this panel. Check your connection and try again.";
  if (feature === "clan") return "The clan could not be generated. Check your AI provider and try again.";
  if (feature === "storyboard") return "The script could not be converted. Check your AI provider and try again.";
  return "The AI could not complete this request. Check your provider settings or try again.";
}

function parseStructuredReply(text) {
  const source = String(text || "").trim();
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI reply did not contain valid JSON.");
  try {
    return JSON.parse(source.slice(start, end + 1));
  } catch (error) {
    throw new Error("The AI reply did not contain valid JSON.");
  }
}

function isNonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validateCharacterDrafts(reply, minimumCount, maximumCount) {
  const characters = reply && reply.characters;
  if (!Array.isArray(characters) || characters.length < minimumCount ||
      characters.length > maximumCount ||
      characters.some(character => !character || !isNonEmptyText(character.name) ||
        !isNonEmptyText(character.profile))) {
    throw new Error("The character reply was not in the expected format.");
  }
  const names = characters.map(character => character.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) throw new Error("The character reply contains duplicate names.");
  return characters.map(character => ({
    name: character.name.trim(),
    profile: character.profile.trim()
  }));
}

async function syncScriptWriterResult(scriptText, projectId, sourceTitle, sourceAssetId) {
  const project = state.projects.find(item => item.id === projectId);
  if (!project || state.activeProjectId !== projectId) {
    throw new Error("The active project changed before the script could be synced.");
  }
  const existingNames = project.assets.characters.map(asset => String(asset.title || "").trim()).filter(Boolean);
  const characterPrompt = [
    "Character Forge: read this script draft and create complete profiles for every clearly named new character.",
    "Return only JSON in this shape: {\"characters\":[{\"name\":\"...\",\"profile\":\"...\"}]}. Return an empty array when there are no new characters.",
    "Skip characters already listed and do not invent extra characters. Include heroes, antagonists, and supporting roles.",
    "Existing characters to skip: " + (existingNames.join(", ") || "none"),
    "Script title: " + sourceTitle,
    "Script draft:\n" + scriptText.slice(0, 18000)
  ].join("\n\n");
  const characterResult = await callAI("characterForge", characterPrompt);
  const characters = validateCharacterDrafts(parseStructuredReply(characterResult.text), 0, 12);
  if (state.activeProjectId !== projectId) {
    throw new Error("The active project changed before the script could be synced.");
  }

  const existingWorld = project.assets.world.map(asset =>
    asset.title + "\n" + String(asset.body || "")).join("\n\n").slice(0, 9000);
  const worldPrompt = [
    "World Smith: extract and develop the setting, culture, technology, history, and world rules established by this script draft.",
    "Keep existing canon consistent. Return concise, useful Markdown world notes, not a script recap.",
    "Existing world notes:\n" + (existingWorld || "No world notes exist yet."),
    "Script title: " + sourceTitle,
    "Script draft:\n" + scriptText.slice(0, 18000)
  ].join("\n\n");
  const worldResult = await callAI("worldSmith", worldPrompt);
  const worldNotes = worldResult.text.trim();
  if (!worldNotes) throw new Error("World Smith returned no world notes.");
  if (state.activeProjectId !== projectId) {
    throw new Error("The active project changed before the script could be synced.");
  }

  let charactersAdded = 0;
  for (const draft of characters) {
    const existing = project.assets.characters.find(asset =>
      String(asset.title || "").trim().toLowerCase() === draft.name.toLowerCase());
    if (existing) {
      if (!String(existing.body || "").trim()) {
        existing.body = draft.profile;
        existing.sourceAssetId = sourceAssetId || existing.sourceAssetId || null;
        existing.updatedAt = new Date().toISOString();
        charactersAdded++;
      }
      continue;
    }
    const emptySlot = project.assets.characters.find(asset =>
      /^new character(?:\s+\d+)?$/i.test(String(asset.title || "").trim()) &&
      !String(asset.body || "").trim());
    if (emptySlot) {
      emptySlot.title = draft.name;
      emptySlot.body = draft.profile;
      emptySlot.updatedAt = new Date().toISOString();
    } else {
      project.assets.characters.push({
        id: uid("asset"),
        title: draft.name,
        body: draft.profile,
        sourceAssetId: sourceAssetId || null,
        generatedBy: "characterForge",
        updatedAt: new Date().toISOString()
      });
    }
    charactersAdded++;
  }

  const cleanTitle = String(sourceTitle || "Script Draft").replace(/[\r\n]+/g, " ").trim().slice(0, 80);
  const noteTitle = "Script World Notes — " + (cleanTitle || "Script Draft");
  let worldAsset = project.assets.world.find(asset => asset.title === noteTitle);
  if (!worldAsset) {
    worldAsset = project.assets.world.find(asset =>
      /^(?:new world(?:\s+\d+)?|world)$/i.test(String(asset.title || "").trim()) &&
      !String(asset.body || "").trim());
  }
  if (worldAsset) {
    if (!String(worldAsset.body || "").trim() && worldAsset.title !== "World") worldAsset.title = noteTitle;
    worldAsset.body = worldNotes;
    worldAsset.sourceAssetId = sourceAssetId || worldAsset.sourceAssetId || null;
    worldAsset.generatedBy = "worldSmith";
    worldAsset.updatedAt = new Date().toISOString();
  } else {
    worldAsset = {
      id: uid("asset"),
      title: project.assets.world.length ? noteTitle : "World",
      body: worldNotes,
      sourceAssetId: sourceAssetId || null,
      generatedBy: "worldSmith",
      updatedAt: new Date().toISOString()
    };
    project.assets.world.push(worldAsset);
  }
  const saved = saveState();
  renderAll();
  return { charactersAdded, worldTitle: worldAsset ? worldAsset.title : noteTitle, saved };
}

function slug(value) {
  return String(value || "asset").toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "asset";
}

function truncateByChars(value, limit) {
  return value && value.length > limit ? value.slice(0, limit) : (value || "");
}

function renderProjects() {
  const select = document.getElementById("projectSelect");
  select.innerHTML = "";
  for (const project of state.projects) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = project.title;
    option.selected = project.id === state.activeProjectId;
    select.appendChild(option);
  }
  const project = getActiveProject();
  document.getElementById("seedIdea").value = project ? project.seedIdea : "";
}

function renderAssetTree() {
  const project = getActiveProject();
  const tree = document.getElementById("assetTree");
  tree.innerHTML = "";
  if (!project) return;
  for (const section of Object.keys(project.assets)) {
    const sectionDiv = document.createElement("div");
    sectionDiv.className = "section";
    const header = document.createElement("div");
    header.className = "section-header";
    header.innerHTML = "<span>" + SECTION_NAMES[section] + "</span>";
    const add = document.createElement("button");
    add.textContent = "+";
    add.title = "Add " + SECTION_NAMES[section];
    add.setAttribute("aria-label", "Add " + SECTION_NAMES[section] + " asset");
    add.addEventListener("click", () => {
      addAsset(section);
      renderAll();
      setWorkspacePanel("editor");
      setStatus("Saved");
    });
    header.appendChild(add);
    sectionDiv.appendChild(header);
    if (section === "characters") {
      const generateClan = document.createElement("button");
      generateClan.type = "button";
      generateClan.className = "section-create-btn";
      generateClan.textContent = clanGenerating ? "Generating clan..." : "✦ Generate Clan / Faction";
      generateClan.title = "Create clan lore in World and three linked character profiles";
      generateClan.disabled = clanGenerating;
      generateClan.addEventListener("click", openClanDialog);
      sectionDiv.appendChild(generateClan);
    }
    for (const asset of project.assets[section]) {
      const row = document.createElement("button");
      row.className = "asset-row" + (asset.id === state.activeAssetId ? " active" : "");
      row.textContent = asset.title;
      row.addEventListener("click", () => {
        state.activeAssetId = asset.id;
        saveState();
        renderAll();
        setWorkspacePanel("editor");
      });
      sectionDiv.appendChild(row);
    }
    tree.appendChild(sectionDiv);
  }
}

function renderEditor() {
  const asset = getActiveAsset();
  const section = getActiveAssetSection();
  const help = document.getElementById("editorHelp");
  const storyboardContainer = document.getElementById("storyboardContainer");
  const isStoryboard = section === "storyboards";
  const convertButton = document.getElementById("convertToComicBtn");
  const scenePacketButton = document.getElementById("buildScenePacketBtn");
  const regenerateButton = document.getElementById("regenerateConnectedBtn");
  const isScript = isScriptAsset(asset, section);
  document.getElementById("assetTitle").value = asset ? asset.title : "";
  document.getElementById("assetBody").value = asset ? asset.body : "";
  document.getElementById("assetBody").hidden = isStoryboard;
  storyboardContainer.hidden = !isStoryboard;
  convertButton.hidden = !isScript;
  convertButton.disabled = storyboardGenerating;
  scenePacketButton.hidden = !(asset && section === "episodes" && String(asset.body || "").trim());
  const connectedCount = asset ? collectDependentAssets(getActiveProject(), asset.id).length : 0;
  regenerateButton.hidden = !connectedCount;
  regenerateButton.disabled = regenerationGenerating;
  regenerateButton.textContent = regenerationGenerating ? "Regenerating..." : "↻ Regenerate " + connectedCount + " connected";
  document.getElementById("assetBody").placeholder = asset ? "Write or paste story material..." : "Select or add an asset.";
  help.textContent = isStoryboard
    ? "Six-panel storyboard for " + parseStoryboardTitle(asset) + ". Draw any panel with Puter."
    : asset
    ? "Editing " + SECTION_NAMES[section] + ". Changes autosave. Ask an agent on the right to draft text, then add its reply here."
    : "Select an asset on the left, or use a section’s + button. Ask an agent on the right to draft content for you.";
  document.getElementById("deleteAssetBtn").disabled = !asset;
  document.getElementById("downloadMdBtn").disabled = !asset || isStoryboard;
  document.getElementById("relBtn").disabled = !asset || section !== "characters";
  document.getElementById("formatChatLogBtn").disabled = !asset || section !== "chatLogs";
  document.getElementById("transcriptPreview").hidden = true;
  if (isStoryboard) renderComicStoryboard(asset, storyboardContainer);
  else storyboardContainer.replaceChildren();
}

function isScriptAsset(asset, section) {
  return Boolean(asset && section === "episodes" &&
    /(^|\n)\s*(?:INT\.|EXT\.|INT\/EXT\.|FADE IN\b|FADE OUT\b|SCENE\s+\d+\b)/im.test(asset.body));
}

function parseStoryboardTitle(asset) {
  try {
    const data = JSON.parse(asset.body);
    return data.sourceTitle || "your script";
  } catch (error) {
    return "your script";
  }
}

function getActiveAssetSection() {
  const project = getActiveProject();
  if (!project) return null;
  for (const section of Object.keys(project.assets)) {
    if (project.assets[section].some(asset => asset.id === state.activeAssetId)) return section;
  }
  return null;
}

function renderAgents() {
  const select = document.getElementById("agentSelect");
  select.innerHTML = "";
  for (const id of Object.keys(AGENTS)) {
    const agent = AGENTS[id];
    const option = document.createElement("option");
    option.value = id;
    option.textContent = agent.icon + " " + agent.name;
    option.selected = id === selectedAgentId;
    select.appendChild(option);
  }
  const reviewButton = document.getElementById("reviewProjectBtn");
  if (reviewButton) reviewButton.hidden = selectedAgentId !== "reviewer";
}

function hydrateProjectChat() {
  const project = getActiveProject();
  if (!project) return;
  if (!Array.isArray(project.chatMessages)) project.chatMessages = [];
  if (chatProjectId === project.id) return;
  chatMessages.splice(0, chatMessages.length, ...project.chatMessages.slice(-80));
  chatProjectId = project.id;
}

function saveProjectChat() {
  const project = getActiveProject();
  if (!project) return;
  project.chatMessages = chatMessages.slice(-80);
  saveState();
}

function renderChat() {
  hydrateProjectChat();
  const transcript = document.getElementById("chatTranscript");
  transcript.innerHTML = "";
  if (!chatMessages.length && !chatThinking) {
    const empty = document.createElement("div");
    empty.className = "chat-empty";
    empty.textContent = "Agent replies will appear here and stay with this project.";
    transcript.appendChild(empty);
  }
  for (const message of chatMessages) {
    const bubble = document.createElement("div");
    bubble.className = "bubble " + message.role;
    bubble.textContent = message.text;
    if (message.role === "assistant") {
      if (message.pendingApproval) {
        const pending = document.createElement("span");
        pending.className = "reply-saved pending-reply";
        pending.textContent = "Waiting for approval before saving connected assets";
        bubble.appendChild(pending);
      } else if (message.savedAssetTitle) {
        const saved = document.createElement("span");
        saved.className = "reply-saved";
        saved.textContent = "Saved to " + message.savedAssetTitle;
        bubble.appendChild(saved);
      }
      const insert = document.createElement("button");
      insert.textContent = message.savedAssetTitle ? "Add a copy to the selected asset" : "Add reply to this asset";
      insert.title = getActiveAsset()
        ? "Append this reply to the selected asset"
        : "No asset is selected; this will create a Chat Log";
      insert.addEventListener("click", () => insertReply(message.text, message));
      bubble.appendChild(insert);
    }
    transcript.appendChild(bubble);
  }
  if (chatThinking) {
    const indicator = document.createElement("div");
    indicator.className = "typing-indicator";
    indicator.setAttribute("role", "status");
    indicator.setAttribute("aria-label", "AI is thinking");
    indicator.innerHTML = "<span></span><span></span><span></span>";
    transcript.appendChild(indicator);
  }
  transcript.scrollTop = transcript.scrollHeight;
}

function renderContinuityNotice() {
  const notice = document.getElementById("continuityNotice");
  const project = getActiveProject();
  if (!notice || !project) return;
  const findings = Array.isArray(project.continuityFindings) && project.continuityFindings.length
    ? project.continuityFindings
    : collectContinuityFindings(project);
  notice.hidden = !findings.length;
  if (findings.length) {
    notice.textContent = findings.length + " continuity warning(s). Open Project Health to inspect them.";
    notice.title = findings.slice(0, 3).map(finding => finding.title + ": " + finding.detail).join("\n");
  }
}

function renderApprovalQueue() {
  const panel = document.getElementById("approvalQueue");
  const list = document.getElementById("approvalQueueList");
  const count = document.getElementById("approvalQueueCount");
  const project = getActiveProject();
  if (!panel || !list || !count || !project) return;
  const pending = Array.isArray(project.pendingChanges) ? project.pendingChanges : [];
  panel.hidden = automationMode !== "review" || !pending.length;
  count.textContent = pending.length ? String(pending.length) : "";
  list.replaceChildren();
  for (const change of pending) {
    const item = document.createElement("article");
    item.className = "approval-item";
    const title = document.createElement("strong");
    title.textContent = change.title;
    const detail = document.createElement("p");
    detail.textContent = change.kind === "regeneration"
      ? change.agentName + " proposes refreshing " + change.dependentIds.length + " connected asset(s)."
      : change.agentName + " will add this to " + SECTION_NAMES[change.section] + ".";
    const actions = document.createElement("div");
    actions.className = "approval-actions";
    const approve = document.createElement("button");
    approve.className = "primary";
    approve.type = "button";
    approve.textContent = "Approve";
    approve.addEventListener("click", () => approvePendingChange(change.id));
    const reject = document.createElement("button");
    reject.type = "button";
    reject.textContent = "Reject";
    reject.addEventListener("click", () => rejectPendingChange(change.id));
    actions.append(approve, reject);
    item.append(title, detail, actions);
    list.appendChild(item);
  }
}

function renderAll() {
  renderProjects();
  renderAssetTree();
  renderEditor();
  renderAgents();
  renderChat();
  renderContinuityNotice();
  renderApprovalQueue();
  if (typeof updateImageStudioAccess === "function") updateImageStudioAccess();
  const mapContainer = document.getElementById("mapContainer");
  if (!mapContainer.hidden) renderRelationshipMap(mapContainer);
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveState();
    renderContinuityNotice();
    setStatus("Saved");
  }, 300);
}

function isPlaceholderAsset(asset) {
  return Boolean(asset && !String(asset.body || "").trim() &&
    /^new (?:story bible|world|character|episode|storyboard|fight|chat log)/i.test(String(asset.title || "").trim()));
}

function isChatLogRequest(message) {
  return /\bchat\s*logs?|conversation(?:s)?|text messages?|message thread|dialogue transcript|SMS|DMs?\b/i.test(String(message || ""));
}

function createGeneratedAssetTitle(project, section, agentId, userMessage) {
  const label = section === "chatLogs"
    ? "Chat Log"
    : AGENT_OUTPUT_LABELS[agentId] || SECTION_NAMES[section] || "Draft";
  const phrase = String(userMessage || "").replace(/\s+/g, " ").trim()
    .replace(/[.!?]+$/, "").slice(0, 54);
  const base = label + (phrase ? " — " + phrase : "");
  let title = base;
  let number = 2;
  while (project.assets[section].some(asset => asset.title === title)) {
    title = base + " " + number++;
  }
  return title;
}

function upsertGeneratedAsset(section, agentId, userMessage, body, projectId, options) {
  const project = state.projects.find(item => item.id === projectId);
  if (!project || state.activeProjectId !== projectId) {
    throw new Error("The active project changed before the agent draft could be saved.");
  }
  const active = getActiveAsset();
  const activeSection = getActiveAssetSection();
  const sourceAssetId = active && String(active.body || "").trim() ? active.id : null;
  let asset = options && options.targetAssetId
    ? project.assets[section].find(item => item.id === options.targetAssetId) || null
    : null;
  if (!asset && !(options && options.forceNew)) asset = active && activeSection === section &&
    (!String(active.body || "").trim() || isPlaceholderAsset(active)) ? active : null;
  if (!asset) {
    asset = {
      id: uid("asset"),
      title: options && options.title || createGeneratedAssetTitle(project, section, agentId, userMessage),
      body: "",
      generatedBy: agentId,
      sourceAssetId: options && options.sourceAssetId || sourceAssetId,
      updatedAt: new Date().toISOString()
    };
    project.assets[section].push(asset);
  }
  asset.body = String(body || "").trim();
  asset.generatedBy = agentId;
  if (!asset.sourceAssetId && sourceAssetId && asset.id !== sourceAssetId) asset.sourceAssetId = sourceAssetId;
  asset.updatedAt = new Date().toISOString();
  return asset;
}

async function routeAgentReply(agentId, userMessage, reply, projectId, sourceMessage, options) {
  const project = state.projects.find(item => item.id === projectId);
  if (!project || state.activeProjectId !== projectId) {
    throw new Error("The active project changed before the agent draft could be connected.");
  }
  if (!AGENT_OUTPUT_SECTIONS[agentId]) return null;
  const activeSection = getActiveAssetSection();
  const saveAsChatLog = agentId === "scriptWriter" &&
    (isChatLogRequest(userMessage) || activeSection === "chatLogs");
  const section = options && options.section || (saveAsChatLog ? "chatLogs" : AGENT_OUTPUT_SECTIONS[agentId]);
  const active = getActiveAsset();
  const targetAssetId = active && getActiveAssetSection() === section &&
    (!String(active.body || "").trim() || isPlaceholderAsset(active)) ? active.id : null;
  if (automationMode === "review" && !(options && options.approve)) {
    const proposal = {
      id: uid("change"),
      agentId,
      agentName: AGENTS[agentId].name,
      userMessage,
      reply,
      projectId,
      section,
      title: createGeneratedAssetTitle(project, section, agentId, userMessage),
      sourceAssetId: active && String(active.body || "").trim() ? active.id : null,
      targetAssetId,
      createdAt: new Date().toISOString()
    };
    project.pendingChanges.push(proposal);
    sourceMessage.pendingApproval = true;
    sourceMessage.pendingChangeId = proposal.id;
    saveState();
    renderAll();
    setWorkspacePanel("assistant");
    return { pending: true, proposal, notices: [], saved: true };
  }
  const asset = upsertGeneratedAsset(section, agentId, userMessage, reply, projectId, options);
  let storyboard = null;
  const notices = [];

  if (agentId === "scriptWriter") {
    try {
      setStatus("Character Forge and World Smith are syncing this draft...");
      const sync = await syncScriptWriterResult(reply, projectId, asset.title, asset.id);
      if (!sync.saved) notices.push("browser storage is full");
    } catch (error) {
      console.error("Script agent collaboration failed.", error);
      notices.push("Character Forge / World Smith sync needs another try");
    }

    if (section === "episodes") {
      try {
        storyboardGenerating = true;
        state.activeAssetId = asset.id;
        renderEditor();
        setStatus("Storyboard agent is planning six connected panels...");
        storyboard = await createStoryboardFromScript(asset, project);
      } catch (error) {
        console.error("Automatic storyboard creation failed.", error);
        notices.push("the storyboard plan could not be created");
      } finally {
        storyboardGenerating = false;
      }
    }
  }

  if (storyboard) {
    sourceMessage.storyboardAssetTitle = storyboard.title;
    sourceMessage.savedAssetTitle = asset.title;
    state.activeAssetId = storyboard.id;
  } else {
    sourceMessage.savedAssetTitle = asset.title;
    state.activeAssetId = asset.id;
  }
  const saved = saveState();
  renderAll();
  setWorkspacePanel("editor");
  return { asset, storyboard, notices, saved };
}

async function approvePendingChange(changeId) {
  const project = getActiveProject();
  const proposal = project && project.pendingChanges.find(change => change.id === changeId);
  if (!project || !proposal) return;
  project.pendingChanges = project.pendingChanges.filter(change => change.id !== changeId);
  if (proposal.kind === "regeneration") {
    saveState();
    renderAll();
    await regenerateConnectedAssets(proposal.rootAssetId, { approved: true });
    return;
  }
  const message = chatMessages.find(item => item.pendingChangeId === changeId) || { role: "assistant", text: proposal.reply };
  message.pendingApproval = false;
  try {
    const result = await routeAgentReply(proposal.agentId, proposal.userMessage, proposal.reply,
      project.id, message, {
        approve: true,
        section: proposal.section,
        title: proposal.title,
        sourceAssetId: proposal.sourceAssetId,
        targetAssetId: proposal.targetAssetId
      });
    setStatus(result && result.storyboard ? "Approved and connected storyboard generation completed." : "Approved and saved to " + result.asset.title + ".");
  } catch (error) {
    console.error("Approved change failed.", error);
    project.pendingChanges.push(proposal);
    message.pendingApproval = true;
    setStatus("The approved change could not be saved. It remains in the approval queue.", "error");
    saveState();
    renderAll();
  }
}

function rejectPendingChange(changeId) {
  const project = getActiveProject();
  if (!project) return;
  project.pendingChanges = project.pendingChanges.filter(change => change.id !== changeId);
  const message = chatMessages.find(item => item.pendingChangeId === changeId);
  if (message) {
    message.pendingApproval = false;
    message.rejected = true;
  }
  saveProjectChat();
  renderAll();
  setStatus("Proposed change rejected.");
}

function insertReply(text, message) {
  let asset = getActiveAsset();
  if (!asset) {
    asset = addAsset("chatLogs");
  }
  asset.body = (asset.body ? asset.body + "\n\n" : "") + text;
  asset.updatedAt = new Date().toISOString();
  if (message) message.savedAssetTitle = asset.title;
  saveProjectChat();
  renderAll();
  setWorkspacePanel("editor");
  setStatus("Saved");
}

async function sendChat() {
  const input = document.getElementById("chatInput");
  const message = input.value.trim();
  if (!message || chatThinking) return;
  const agentId = selectedAgentId;
  const projectId = state.activeProjectId;
  chatMessages.push({ role: "user", text: message });
  saveProjectChat();
  renderChat();
  input.value = "";
  chatThinking = true;
  renderChat();
  setStatus("Thinking...");
  if (agentId === "reviewer") {
    chatThinking = false;
    renderChat();
    await runProjectReview(message);
    return;
  }
  try {
    const result = await callAI(agentId, message);
    const replyMessage = { role: "assistant", text: result.text };
    chatMessages.push(replyMessage);
    saveProjectChat();
    renderChat();
    try {
      const routed = await routeAgentReply(agentId, message, result.text, projectId, replyMessage);
      if (routed && routed.pending) {
        setStatus("Draft queued for approval. Review the proposed change in the Agent panel.");
      } else if (routed && routed.notices.length) {
        setStatus("Answered via " + result.providerName + ". Saved to " +
          (routed.storyboard ? routed.storyboard.title : routed.asset.title) +
          "; " + routed.notices.join("; ") + ".", "error");
      } else if (routed) {
        setStatus("Answered via " + result.providerName + ". Saved to " +
          (routed.storyboard ? routed.storyboard.title : routed.asset.title) + ".");
      } else {
        setStatus("Answered via " + result.providerName);
      }
    } catch (error) {
      console.error("Agent draft routing failed.", error);
      const routeError = friendlyErrorMessage(error, "chat");
      chatMessages.push({ role: "error", text: routeError });
      saveProjectChat();
      renderChat();
      setStatus(routeError, "error");
    }
  } catch (error) {
    console.error("Chat request failed.", error);
    const friendlyMessage = friendlyErrorMessage(error, "chat");
    chatMessages.push({ role: "error", text: friendlyMessage });
    saveProjectChat();
    renderChat();
    setStatus(friendlyMessage, "error");
  } finally {
    chatThinking = false;
    saveProjectChat();
    renderChat();
  }
}

function toggleRelationshipMap() {
  const container = document.getElementById("mapContainer");
  const button = document.getElementById("mapBtn");
  const show = container.hidden;
  container.hidden = !show;
  button.setAttribute("aria-expanded", String(show));
  if (show) renderRelationshipMap(container);
}

function insertRelationshipPrefix() {
  const editor = document.getElementById("assetBody");
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  editor.setRangeText("REL: ", start, end, "end");
  editor.focus();
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}

function renderChatLogPreview() {
  const asset = getActiveAsset();
  const preview = document.getElementById("transcriptPreview");
  if (!asset) return;
  preview.replaceChildren();
  for (const line of asset.body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = line.match(/^\s*([^:]+):\s*(.*)$/);
    const row = document.createElement("div");
    row.className = "transcript-line";
    if (match) {
      const speaker = document.createElement("span");
      speaker.className = "transcript-speaker";
      speaker.textContent = match[1];
      const message = document.createElement("span");
      message.textContent = match[2];
      row.append(speaker, message);
    } else {
      row.textContent = line;
    }
    preview.appendChild(row);
  }
  preview.hidden = false;
}

function splitEpisodeScenes(body) {
  const source = String(body || "").trim();
  const matches = Array.from(source.matchAll(/(^|\n)\s*((?:INT\.|EXT\.|INT\/EXT\.|FADE IN\b|FADE OUT\b|SCENE\s+\d+\b)[^\n]*)/gim));
  if (!matches.length) return [{ heading: "Episode opening", body: source }];
  return matches.map((match, index) => {
    const start = match.index + match[1].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : source.length;
    return { heading: match[2].trim(), body: source.slice(start, end).trim() };
  });
}

function buildScenePacketBody(project, episode, scenes) {
  const conflict = project.assets.storyBible.find(asset => asset.title === "Main Conflict") ||
    project.assets.storyBible.find(asset => asset.title === "Core Idea");
  const blocks = scenes.map((scene, index) => {
    const sceneText = scene.body.toLowerCase();
    const cast = project.assets.characters.filter(character => sceneText.includes(character.title.trim().toLowerCase()));
    const relatedFights = project.assets.fights.filter(fight => {
      const fightText = String(fight.body || "").toLowerCase();
      return fightText.includes(scene.heading.toLowerCase()) || cast.some(character => fightText.includes(character.title.toLowerCase()));
    });
    const relatedStoryboards = project.assets.storyboards.filter(storyboard => {
      try {
        const data = JSON.parse(storyboard.body);
        return data.sourceAssetId === episode.id || data.sourceTitle === episode.title;
      } catch (error) {
        return false;
      }
    });
    const dialogue = scene.body.split(/\r?\n/).filter(line => /^\s*[A-Z][A-Z0-9 _-]{1,30}:\s*\S+/.test(line));
    const props = scene.body.split(/\r?\n/).filter(line => /\b(holds|carries|uses|wears|draws|grabs|weapon|key|map|artifact|device|relic)\b/i.test(line));
    const location = scene.heading.replace(/^(?:INT\.|EXT\.|INT\/EXT\.)\s*/i, "").trim() || "Unspecified location";
    const panelNotes = relatedStoryboards.flatMap(storyboard => {
      try {
        const data = JSON.parse(storyboard.body);
        return (data.panels || []).map((panel, panelIndex) => "- Panel " + (panelIndex + 1) + ": " + panel.visualDescription + (panel.imageSrc ? " [image generated]" : " [image pending]"));
      } catch (error) {
        return [];
      }
    });
    return [
      "## Scene " + (index + 1) + ": " + scene.heading,
      "### Cast\n" + (cast.length ? cast.map(character => "- " + character.title).join("\n") : "- No named characters detected yet."),
      "### Location\n" + location,
      "### Conflict\n" + (conflict ? conflict.body : "No Main Conflict asset is linked yet."),
      "### Dialogue\n" + (dialogue.length ? dialogue.join("\n") : "No formatted dialogue detected yet."),
      "### Fight choreography\n" + (relatedFights.length ? relatedFights.map(fight => "- " + fight.title + ": " + fight.body).join("\n") : "No related fight choreography yet."),
      "### Props / visual cues\n" + (props.length ? props.join("\n") : "No likely props or visual cues detected yet."),
      "### Storyboard panels\n" + (panelNotes.length ? panelNotes.join("\n") : "No storyboard panels linked yet.")
    ].join("\n\n");
  });
  return "# Scene Packet: " + episode.title + "\n\n" + blocks.join("\n\n");
}

function upsertScenePacketForEpisode(project, episode) {
  const body = buildScenePacketBody(project, episode, splitEpisodeScenes(episode.body));
  let packet = project.assets.scenePackets.find(asset => asset.sourceAssetId === episode.id);
  if (!packet) {
    packet = {
      id: uid("asset"),
      title: episode.title + " Scene Packet",
      body: "",
      sourceAssetId: episode.id,
      generatedBy: "scenePacketBuilder",
      updatedAt: new Date().toISOString()
    };
    project.assets.scenePackets.push(packet);
  }
  packet.body = body;
  packet.updatedAt = new Date().toISOString();
  return packet;
}

function buildScenePacket() {
  const project = getActiveProject();
  const episode = getActiveAsset();
  if (!project || getActiveAssetSection() !== "episodes" || !episode || !String(episode.body || "").trim()) {
    setStatus("Select a written episode before building a scene packet.", "error");
    return;
  }
  const packet = upsertScenePacketForEpisode(project, episode);
  state.activeAssetId = packet.id;
  const saved = saveState();
  renderAll();
  setWorkspacePanel("editor");
  setStatus(saved ? "Scene packet built from " + episode.title + "." : "Scene packet built, but browser storage is full.", saved ? undefined : "error");
}

function projectAssetReferences(project) {
  const references = [];
  for (const [section, assets] of Object.entries(project.assets || {})) {
    for (const asset of Array.isArray(assets) ? assets : []) {
      let sourceAssetId = asset.sourceAssetId || null;
      if (section === "storyboards") {
        try {
          sourceAssetId = JSON.parse(asset.body).sourceAssetId || sourceAssetId;
        } catch (error) {
          // The continuity guard reports invalid storyboard data separately.
        }
      }
      references.push({ id: asset.id, section, title: asset.title, body: String(asset.body || ""), generatedBy: asset.generatedBy, sourceAssetId });
    }
  }
  for (const image of Array.isArray(project.images) ? project.images : []) {
    references.push({ id: image.id, section: "images", title: image.title || "Generated image", body: String(image.prompt || ""), generatedBy: "imageStudio", sourceAssetId: image.sourceAssetId || null });
  }
  return references;
}

function collectDependentAssets(project, rootAssetId) {
  if (!project) return [];
  const references = projectAssetReferences(project);
  const byId = new Map(references.map(reference => [reference.id, reference]));
  const root = byId.get(rootAssetId);
  if (!root) return [];
  const seen = new Set([rootAssetId]);
  const queue = [{ reference: root, depth: 0 }];
  const dependents = [];
  while (queue.length) {
    const current = queue.shift();
    for (const reference of references) {
      if (seen.has(reference.id) || !reference.generatedBy) continue;
      const direct = reference.sourceAssetId === current.reference.id;
      const mentioned = String(current.reference.title || "").trim().length > 2 &&
        reference.body.toLowerCase().includes(String(current.reference.title).trim().toLowerCase());
      if (!direct && !mentioned) continue;
      seen.add(reference.id);
      const dependent = { ...reference, depth: current.depth + 1 };
      dependents.push(dependent);
      queue.push({ reference: dependent, depth: dependent.depth });
    }
  }
  return dependents.sort((a, b) => a.depth - b.depth);
}

async function regenerateImageStudioAsset(project, reference) {
  const image = (project.images || []).find(item => item.id === reference.id);
  if (!image) return;
  if (!window.puter || !window.puter.ai || typeof window.puter.ai.txt2img !== "function") {
    throw new Error("Puter image generation is unavailable.");
  }
  const result = await window.puter.ai.txt2img(image.prompt, { aspect_ratio: "3:4" });
  const source = result && typeof result.src === "string" ? result.src : typeof result === "string" ? result : "";
  if (!isSafeStoryboardImageSource(source)) throw new Error("Puter returned an unsupported image.");
  image.src = source;
  image.createdAt = new Date().toISOString();
}

async function regenerateDependentAsset(project, reference, root) {
  if (reference.section === "scenePackets") {
    const source = findProjectAsset(project, reference.sourceAssetId);
    if (source && project.assets.episodes.includes(source)) upsertScenePacketForEpisode(project, source);
    return;
  }
  if (reference.section === "storyboards") {
    const source = findProjectAsset(project, reference.sourceAssetId);
    if (source && project.assets.episodes.includes(source)) await createStoryboardFromScript(source, project, source && project.assets.storyboards.find(asset => asset.id === reference.id));
    return;
  }
  if (reference.section === "images") {
    await regenerateImageStudioAsset(project, reference);
    return;
  }
  if (!reference.generatedBy || !AGENTS[reference.generatedBy]) return;
  const sourceText = root.title + "\n" + String(root.body || "").slice(0, 12000);
  const prompt = [
    "Regenerate this connected " + SECTION_NAMES[reference.section] + " asset so it reflects the changed source material.",
    "Keep established canon that is still compatible. Return only the replacement content, without commentary.",
    "Changed source:\n" + sourceText,
    "Existing dependent asset:\n" + reference.body.slice(0, 12000)
  ].join("\n\n");
  const result = await callAI(reference.generatedBy, prompt);
  const asset = findProjectAsset(project, reference.id);
  if (asset) {
    asset.body = result.text.trim();
    asset.updatedAt = new Date().toISOString();
    asset.generatedBy = reference.generatedBy;
  }
}

async function regenerateConnectedAssets(rootAssetId, options) {
  const project = getActiveProject();
  const root = project && findProjectAsset(project, rootAssetId);
  if (!project || !root) return;
  const dependents = collectDependentAssets(project, rootAssetId);
  if (!dependents.length) {
    setStatus("No generated assets are connected to " + root.title + ".");
    renderEditor();
    return;
  }
  if (automationMode === "review" && !(options && options.approved)) {
    project.pendingChanges.push({
      id: uid("change"),
      kind: "regeneration",
      title: "Regenerate connected assets for " + root.title,
      rootAssetId,
      dependentIds: dependents.map(asset => asset.id),
      agentName: "Continuity Guard",
      createdAt: new Date().toISOString()
    });
    saveState();
    renderAll();
    setWorkspacePanel("assistant");
    setStatus("Regeneration queued for approval.");
    return;
  }
  regenerationGenerating = true;
  renderEditor();
  setStatus("Regenerating " + dependents.length + " connected asset(s)...");
  const failures = [];
  try {
    for (const dependent of dependents) {
      try {
        await regenerateDependentAsset(project, dependent, root);
      } catch (error) {
        console.error("Connected regeneration failed for " + dependent.title, error);
        failures.push(dependent.title);
      }
    }
    saveState();
    renderAll();
    state.activeAssetId = root.id;
    renderAll();
    setStatus(failures.length
      ? "Regeneration finished with issues: " + failures.join(", ")
      : "Regenerated " + dependents.length + " connected asset(s) from " + root.title + ".", failures.length ? "error" : undefined);
  } finally {
    regenerationGenerating = false;
    renderEditor();
  }
}

function openClanDialog() {
  const dialog = document.getElementById("clanDialog");
  document.getElementById("clanForm").reset();
  dialog.showModal();
  document.getElementById("clanThemeInput").focus();
}

function validateClanReply(reply, project) {
  const clan = reply && reply.clan;
  const members = reply && reply.characters;
  const requiredClanFields = ["name", "summary", "attire", "architecture", "coreValues", "customs", "tension"];
  if (!clan || requiredClanFields.some(field => !isNonEmptyText(clan[field]))) {
    throw new Error("The clan reply was not in the expected format.");
  }
  if (!Array.isArray(members) || members.length !== 3 ||
      members.some(member => !member || !isNonEmptyText(member.name) ||
        !isNonEmptyText(member.archetype) || !isNonEmptyText(member.profile))) {
    throw new Error("The clan reply was not in the expected format.");
  }
  const existingNames = project.assets.characters.map(asset => asset.title.trim().toLowerCase());
  const generatedNames = members.map(member => member.name.trim().toLowerCase());
  if (new Set(generatedNames).size !== 3 || generatedNames.some(name => existingNames.includes(name))) {
    throw new Error("The clan reply needs three unique character names.");
  }
  return { clan, members };
}

async function generateClanFaction(theme) {
  if (clanGenerating) return;
  const project = getActiveProject();
  if (!project || !theme.trim()) {
    setStatus("Enter a clan name or theme before generating.", "error");
    return;
  }

  clanGenerating = true;
  renderAssetTree();
  setStatus("Creating clan lore and three character profiles...");
  const existingNames = project.assets.characters.map(asset => asset.title).join(", ") || "none";
  const prompt = [
    "Create a distinctive clan or faction and exactly three archetype characters who belong to it.",
    "Return only a JSON object with this shape:",
    '{"clan":{"name":"...","summary":"...","attire":"...","architecture":"...","coreValues":"...","customs":"...","tension":"..."},"characters":[{"name":"...","archetype":"...","profile":"..."}]}',
    "Write useful, specific Markdown-free plain text in each value. The three names must be distinct and must not match existing characters.",
    "Do not include REL lines; the app adds links between all three members.",
    "Name or theme: " + theme.trim(),
    "Existing character names to avoid: " + existingNames
  ].join("\n\n");

  try {
    const result = await callAI("worldSmith", prompt);
    const generated = validateClanReply(parseStructuredReply(result.text), project);
    const clan = generated.clan;
    const memberNames = generated.members.map(member => member.name.trim());
    const worldBody = [
      "## " + clan.name,
      clan.summary,
      "### Attire\n" + clan.attire,
      "### Architecture\n" + clan.architecture,
      "### Core values\n" + clan.coreValues,
      "### Customs\n" + clan.customs,
      "### Internal tension\n" + clan.tension,
      "### Founding members\n" + memberNames.map(name => "- " + name).join("\n")
    ].join("\n\n");
    const worldAsset = {
      id: uid("asset"),
      title: clan.name.trim(),
      body: worldBody,
      updatedAt: new Date().toISOString()
    };
    const characterAssets = generated.members.map(member => {
      const name = member.name.trim();
      const links = memberNames.filter(other => other !== name)
        .map(other => "REL: " + other + " | ally").join("\n");
      return {
        id: uid("asset"),
        title: name,
        body: "## " + name + " — " + member.archetype.trim() + "\n\n" +
          member.profile.trim() + "\n\nFaction: " + clan.name.trim() + "\n\n" + links,
        updatedAt: new Date().toISOString()
      };
    });
    project.assets.world.push(worldAsset);
    project.assets.characters.push(...characterAssets);
    state.activeAssetId = worldAsset.id;
    const saved = saveState();
    renderAll();
    setWorkspacePanel("editor");
    if (saved) setStatus("Added " + clan.name.trim() + " to World and linked three characters.");
    else setStatus("Clan and characters were created, but browser storage is full. Export a backup.", "error");
  } catch (error) {
    console.error("Clan generation failed.", error);
    setStatus(friendlyErrorMessage(error, "clan"), "error");
  } finally {
    clanGenerating = false;
    renderAssetTree();
  }
}

function parseStoryboardBody(asset) {
  try {
    const data = JSON.parse(asset.body);
    if (!data || !isNonEmptyText(data.sourceTitle) || !Array.isArray(data.panels) || data.panels.length !== 6 ||
        data.panels.some(panel => !panel || !isNonEmptyText(panel.visualDescription) ||
          !isNonEmptyText(panel.imagePrompt) || typeof panel.dialogue !== "string")) return null;
    return data;
  } catch (error) {
    return null;
  }
}

function appendStoryboardText(panel, label, value, className) {
  const block = document.createElement("div");
  block.className = className || "storyboard-copy";
  const heading = document.createElement("strong");
  heading.textContent = label;
  const text = document.createElement("p");
  text.textContent = value || "No dialogue in this panel.";
  block.append(heading, text);
  panel.appendChild(block);
}

function isSafeStoryboardImageSource(source) {
  return typeof source === "string" &&
    (/^https?:\/\//i.test(source) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source));
}

function renderComicStoryboard(asset, container) {
  const storyboard = parseStoryboardBody(asset);
  container.replaceChildren();
  if (!storyboard) {
    container.textContent = "This storyboard is incomplete. Convert the script again to create six panels.";
    return;
  }
  const heading = document.createElement("h2");
  heading.className = "storyboard-title";
  heading.textContent = storyboard.sourceTitle + " — Comic Storyboard";
  container.appendChild(heading);
  const grid = document.createElement("div");
  grid.className = "storyboard-grid";
  storyboard.panels.forEach((panelData, index) => {
    const card = document.createElement("article");
    card.className = "storyboard-panel";
    const title = document.createElement("h3");
    title.textContent = "Panel " + (index + 1);
    card.appendChild(title);
    const imageSource = panelData.imageSrc;
    if (isSafeStoryboardImageSource(imageSource)) {
      const image = document.createElement("img");
      image.className = "storyboard-image";
      image.src = imageSource;
      image.alt = panelData.visualDescription || "Generated comic panel " + (index + 1);
      image.loading = "lazy";
      card.appendChild(image);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "storyboard-image-placeholder";
      placeholder.textContent = "Your panel image will appear here";
      card.appendChild(placeholder);
    }
    appendStoryboardText(card, "Visual", panelData.visualDescription);
    appendStoryboardText(card, "Dialogue", panelData.dialogue || "");
    const drawButton = document.createElement("button");
    drawButton.type = "button";
    drawButton.className = "primary draw-panel-btn";
    drawButton.textContent = imageGenerating.has(asset.id + ":" + index) ? "Drawing..." : "✦ Draw Panel";
    drawButton.title = "Generate this image with Puter.js; provider usage may apply";
    drawButton.disabled = imageGenerating.has(asset.id + ":" + index);
    drawButton.addEventListener("click", () => drawStoryboardPanel(asset.id, index));
    card.appendChild(drawButton);
    grid.appendChild(card);
  });
  container.appendChild(grid);
}

function findProjectAsset(project, assetId) {
  for (const section of Object.keys(project.assets)) {
    const asset = project.assets[section].find(item => item.id === assetId);
    if (asset) return asset;
  }
  return null;
}

function validateStoryboardReply(reply) {
  if (!reply || !Array.isArray(reply.panels) || reply.panels.length !== 6) {
    throw new Error("The storyboard reply must contain exactly six panels.");
  }
  return reply.panels.map(panel => {
    if (!panel || !isNonEmptyText(panel.visualDescription) || !isNonEmptyText(panel.imagePrompt) ||
        (typeof panel.dialogue !== "string" && !isNonEmptyText(panel.dialogue))) {
      throw new Error("The storyboard reply was not in the expected format.");
    }
    return {
      visualDescription: panel.visualDescription.trim(),
      dialogue: panel.dialogue.trim(),
      imagePrompt: panel.imagePrompt.trim(),
      imageSrc: ""
    };
  });
}

async function createStoryboardFromScript(source, project, existingAsset) {
  const isEpisode = project && Array.isArray(project.assets.episodes) &&
    project.assets.episodes.some(asset => asset.id === (source && source.id));
  if (!project || !source || !isEpisode || !String(source.body || "").trim()) {
    throw new Error("Select a screenplay in Episodes before converting it.");
  }
  const prompt = [
    "Convert this screenplay into exactly six sequential comic panels.",
    "Return only a JSON object with this shape:",
    '{"panels":[{"visualDescription":"...","dialogue":"...","imagePrompt":"..."}]}',
    "Each panel needs a concise composition and a vivid standalone image prompt. Keep spoken dialogue faithful to the script. Use an empty string when a panel has no dialogue.",
    "Screenplay title: " + source.title,
    "Screenplay:\n" + source.body.slice(0, 18000)
  ].join("\n\n");
  const result = await callAI("scriptWriter", prompt);
  const panels = validateStoryboardReply(parseStructuredReply(result.text));
  let previousPanels = [];
  if (existingAsset) {
    try {
      previousPanels = JSON.parse(existingAsset.body).panels || [];
    } catch (error) {
      previousPanels = [];
    }
  }
  panels.forEach((panel, index) => {
    if (previousPanels[index] && previousPanels[index].imageSrc) panel.imageSrc = previousPanels[index].imageSrc;
  });
  const storyboard = {
    sourceTitle: source.title,
    sourceAssetId: source.id,
    panels
  };
  const asset = existingAsset || {
    id: uid("asset"),
    title: source.title + " Comic Storyboard",
    body: "",
    generatedBy: "scriptWriter",
    updatedAt: new Date().toISOString()
  };
  asset.body = JSON.stringify(storyboard, null, 2);
  asset.sourceAssetId = source.id;
  asset.generatedBy = "scriptWriter";
  asset.updatedAt = new Date().toISOString();
  if (!existingAsset) project.assets.storyboards.push(asset);
  return asset;
}

async function convertActiveScriptToStoryboard() {
  if (storyboardGenerating) return;
  const source = getActiveAsset();
  const project = getActiveProject();
  if (!project || !isScriptAsset(source, getActiveAssetSection())) {
    setStatus("Select a screenplay in Episodes before converting it.", "error");
    return;
  }
  storyboardGenerating = true;
  renderEditor();
  setStatus("Breaking the script into six comic panels...");
  try {
    const asset = await createStoryboardFromScript(source, project);
    state.activeAssetId = asset.id;
    const saved = saveState();
    renderAll();
    setWorkspacePanel("editor");
    if (saved) setStatus("Created a six-panel storyboard from " + source.title + ".");
    else setStatus("Storyboard created, but browser storage is full. Export a backup.", "error");
  } catch (error) {
    console.error("Storyboard conversion failed.", error);
    setStatus(friendlyErrorMessage(error, "storyboard"), "error");
  } finally {
    storyboardGenerating = false;
    renderEditor();
  }
}

async function drawStoryboardPanel(assetId, panelIndex) {
  const project = getActiveProject();
  const asset = project && findProjectAsset(project, assetId);
  const storyboard = asset && parseStoryboardBody(asset);
  if (!asset || !storyboard || !storyboard.panels[panelIndex]) {
    setStatus("This panel is no longer available. Reopen the storyboard and try again.", "error");
    return;
  }
  const key = asset.id + ":" + panelIndex;
  if (imageGenerating.has(key)) return;
  if (!window.puter || !window.puter.ai || typeof window.puter.ai.txt2img !== "function") {
    setStatus("Puter image generation is unavailable. Check your internet connection and reload.", "error");
    return;
  }

  imageGenerating.add(key);
  if (state.activeAssetId === asset.id) renderAll();
  setStatus("Drawing panel " + (panelIndex + 1) + " with Puter...");
  try {
    const image = await window.puter.ai.txt2img(storyboard.panels[panelIndex].imagePrompt, {
      aspect_ratio: "3:4"
    });
    const imageSource = image && typeof image.src === "string" ? image.src :
      typeof image === "string" ? image : "";
    if (!isSafeStoryboardImageSource(imageSource)) {
      throw new Error("Puter returned an unsupported image.");
    }
    storyboard.panels[panelIndex].imageSrc = imageSource;
    asset.body = JSON.stringify(storyboard, null, 2);
    asset.updatedAt = new Date().toISOString();
    const saved = saveState();
    if (state.activeAssetId === asset.id) renderAll();
    if (saved) setStatus("Panel " + (panelIndex + 1) + " image generated and saved.");
    else setStatus("Panel image is ready, but browser storage is full. Export a backup.", "error");
  } catch (error) {
    console.error("Panel image generation failed.", error);
    setStatus(friendlyErrorMessage(error, "image"), "error");
  } finally {
    imageGenerating.delete(key);
    if (state.activeAssetId === asset.id) renderAll();
  }
}

function buildProjectReviewSnapshot(project) {
  const sections = [];
  const inventory = [];
  const images = [];
  for (const [section, label] of Object.entries(SECTION_NAMES)) {
    const assets = Array.isArray(project.assets[section]) ? project.assets[section] : [];
    let sectionImages = 0;
    for (const asset of assets) {
      if (section === "storyboards") {
        const storyboard = parseStoryboardBody(asset);
        if (!storyboard) {
          sections.push("### Storyboard: " + asset.title + "\nIncomplete storyboard data.");
          continue;
        }
        const panels = storyboard.panels.map((panel, index) => {
          const imageReady = isSafeStoryboardImageSource(panel.imageSrc);
          if (imageReady) {
            images.push({
              src: panel.imageSrc,
              alt: storyboard.sourceTitle + ", panel " + (index + 1) + ": " + panel.visualDescription
            });
            sectionImages++;
          }
          return [
            "Panel " + (index + 1) + " (image " + (imageReady ? "attached" : "not generated") + ")",
            "Visual: " + panel.visualDescription,
            "Dialogue: " + (panel.dialogue || "None"),
            "Image prompt: " + panel.imagePrompt
          ].join("\n");
        }).join("\n\n");
        sections.push("### Storyboard: " + asset.title + "\nSource script: " +
          storyboard.sourceTitle + "\n\n" + panels);
      } else {
        sections.push("### " + label + ": " + asset.title + "\n" +
          (typeof asset.body === "string" && asset.body.trim() ? asset.body : "(Empty asset)"));
      }
    }
    inventory.push({
      label,
      count: assets.length,
      images: sectionImages,
      titles: assets.map(asset => asset.title)
    });
  }
  const imageStudioImages = Array.isArray(project.images) ? project.images : [];
  if (imageStudioImages.length) {
    for (const image of imageStudioImages) {
      if (isSafeStoryboardImageSource(image.src)) {
        images.push({
          src: image.src,
          alt: image.title || "Image Studio generated image"
        });
      }
      sections.push("### Image Studio: " + (image.title || "Generated image") + "\n" +
        "Prompt: " + (image.prompt || "No prompt recorded."));
    }
    inventory.push({
      label: "Image Studio",
      count: imageStudioImages.length,
      images: imageStudioImages.filter(image => isSafeStoryboardImageSource(image.src)).length,
      titles: imageStudioImages.map(image => image.title || "Generated image")
    });
  }
  const unsavedReplies = chatMessages.filter(message => message.role === "assistant");
  if (unsavedReplies.length) {
    sections.push("### Unsaved AI replies (not yet part of the project backup)\n" +
      unsavedReplies.map((message, index) => "Reply " + (index + 1) + ":\n" + message.text).join("\n\n"));
    inventory.push({
      label: "Unsaved AI replies",
      count: unsavedReplies.length,
      images: 0,
      titles: []
    });
  }
  const seed = project.seedIdea ? "Project seed idea:\n" + project.seedIdea : "";
  return {
    text: [seed, sections.join("\n\n")].filter(Boolean).join("\n\n"),
    inventory,
    images
  };
}

function renderProjectReview(snapshot, project, report) {
  document.getElementById("reviewProjectName").textContent =
    project.title + " · " + snapshot.images.length + " generated image(s) attached";
  const inventory = document.getElementById("reviewInventory");
  inventory.replaceChildren();
  for (const section of snapshot.inventory) {
    const row = document.createElement("li");
    row.textContent = section.label + ": " + section.count +
      (section.images ? " · " + section.images + " generated image(s)" : "") +
      (section.titles.length ? " — " + section.titles.join(", ") : "");
    inventory.appendChild(row);
  }
  document.getElementById("reviewReport").textContent = report;
  document.getElementById("reviewTextPreview").textContent = snapshot.text || "No written assets yet.";
  const imageSection = document.getElementById("reviewImagesSection");
  const imageGrid = document.getElementById("reviewImages");
  imageGrid.replaceChildren();
  imageSection.hidden = !snapshot.images.length;
  for (const imageData of snapshot.images) {
    const image = document.createElement("img");
    image.src = imageData.src;
    image.alt = imageData.alt;
    image.loading = "lazy";
    imageGrid.appendChild(image);
  }
}

async function runProjectReview(request) {
  if (projectReviewGenerating) return;
  const project = getActiveProject();
  if (!project) {
    setStatus("Open a project before starting a review.", "error");
    return;
  }
  const snapshot = buildProjectReviewSnapshot(project);
  const dialog = document.getElementById("reviewDialog");
  const saveButton = document.getElementById("saveReviewBtn");
  const downloadButton = document.getElementById("downloadReviewedProjectBtn");
  const reviewButton = document.getElementById("reviewProjectBtn");
  const timestamp = new Date().toISOString();
  latestProjectReview = {
    projectId: project.id,
    projectTitle: project.title,
    report: "",
    snapshot,
    createdAt: timestamp,
    assetId: uid("review"),
    saved: false
  };
  renderProjectReview(snapshot, project, "Reviewer is reading your project and generated images...");
  saveButton.disabled = true;
  downloadButton.disabled = true;
  saveButton.textContent = "Save report to Story Bible";
  if (!dialog.open) dialog.showModal();
  projectReviewGenerating = true;
  if (reviewButton) reviewButton.disabled = true;
  setStatus("Reviewer is checking project continuity, writing, and images...");

  const reviewPrompt = [
    "Review the complete project snapshot below and visually inspect every attached generated comic panel image.",
    "Check continuity across all sections, character motivations and relationships, world rules, script structure and dialogue, and whether each image matches its panel description and prompt.",
    "Reference exact asset names and panel numbers. Separate definite problems from optional improvements. Do not claim to have seen an image unless it was attached.",
    "Return a readable report with: Overall assessment, What works, Issues to fix, Image review, and the three highest-priority next edits.",
    "The user asked for this review: " + (request || "Review all project writing and generated images."),
    "Project: " + project.title,
    snapshot.text
  ].join("\n\n");

  try {
    const result = await callAI("reviewer", reviewPrompt,
      snapshot.images.map(image => image.src), { skipContext: true });
    latestProjectReview.report = result.text;
    renderProjectReview(snapshot, project, result.text);
    saveButton.disabled = false;
    downloadButton.disabled = false;
    setStatus("Project review is ready. Inspect the preview before saving or downloading.");
  } catch (error) {
    console.error("Project review failed.", error);
    const message = friendlyErrorMessage(error, "review");
    renderProjectReview(snapshot, project, message);
    setStatus(message, "error");
  } finally {
    projectReviewGenerating = false;
    if (reviewButton) reviewButton.disabled = false;
  }
}

function buildProjectReviewAsset(review) {
  const date = review.createdAt.slice(0, 16).replace("T", " ");
  return {
    id: review.assetId,
    title: "Project Review — " + date,
    body: "## Project review\n\n" + review.report +
      "\n\n## Reviewed project contents\n" + review.snapshot.inventory.map(section =>
        "- " + section.label + ": " + section.count + " asset(s)" +
        (section.images ? ", " + section.images + " generated image(s)" : "")
      ).join("\n"),
    updatedAt: new Date().toISOString()
  };
}

function saveLatestProjectReview() {
  if (!latestProjectReview || !latestProjectReview.report) return;
  const project = state.projects.find(item => item.id === latestProjectReview.projectId);
  if (!project) {
    setStatus("The reviewed project is no longer available.", "error");
    return;
  }
  if (!project.assets.storyBible.some(asset => asset.id === latestProjectReview.assetId)) {
    project.assets.storyBible.push(buildProjectReviewAsset(latestProjectReview));
  }
  const saved = saveState();
  latestProjectReview.saved = saved;
  renderAll();
  if (saved) {
    document.getElementById("saveReviewBtn").textContent = "Saved to Story Bible";
    document.getElementById("saveReviewBtn").disabled = true;
    setStatus("Project review saved to Story Bible.");
  } else {
    setStatus("Review is ready, but browser storage is full. Download the project backup.", "error");
  }
}

function downloadReviewedProject() {
  const project = latestProjectReview &&
    state.projects.find(item => item.id === latestProjectReview.projectId);
  if (!project) {
    setStatus("The reviewed project is no longer available.", "error");
    return;
  }
  const reviewedProject = JSON.parse(JSON.stringify(project));
  if (latestProjectReview.report && !reviewedProject.assets.storyBible.some(asset =>
    asset.id === latestProjectReview.assetId)) {
    reviewedProject.assets.storyBible.push(buildProjectReviewAsset(latestProjectReview));
  }
  exportProjectJson(reviewedProject);
  setStatus("Reviewed project downloaded with the Reviewer report included.");
}
