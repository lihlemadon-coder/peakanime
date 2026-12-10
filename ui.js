const SECTION_NAMES = {
  storyBible: "Story Bible",
  world: "World",
  characters: "Characters",
  episodes: "Episodes",
  fights: "Fights",
  chatLogs: "Chat Logs"
};

let saveTimer = null;
let selectedAgentId = "characterForge";
const chatMessages = [];
let chatThinking = false;

function setStatus(message) {
  const bar = document.getElementById("statusBar");
  const guidedStatus = document.getElementById("guidedStatus");
  const indicator = document.getElementById("systemIndicator");
  const statusLabel = document.getElementById("systemStatusLabel");
  if (bar) bar.textContent = message;
  if (guidedStatus) guidedStatus.textContent = message;
  if (indicator && statusLabel) {
    const thinking = message === "Thinking..." || message === "Thinking";
    indicator.classList.toggle("thinking", thinking);
    indicator.classList.toggle("ready", !thinking);
    statusLabel.textContent = thinking ? "Thinking..." : "System Ready";
  }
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
    add.addEventListener("click", () => {
      addAsset(section);
      renderAll();
      setStatus("Saved");
    });
    header.appendChild(add);
    sectionDiv.appendChild(header);
    for (const asset of project.assets[section]) {
      const row = document.createElement("button");
      row.className = "asset-row" + (asset.id === state.activeAssetId ? " active" : "");
      row.textContent = asset.title;
      row.addEventListener("click", () => {
        state.activeAssetId = asset.id;
        saveState();
        renderAll();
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
  document.getElementById("assetTitle").value = asset ? asset.title : "";
  document.getElementById("assetBody").value = asset ? asset.body : "";
  document.getElementById("assetBody").placeholder = asset ? "Write or paste story material..." : "Select or add an asset.";
  help.textContent = asset
    ? "Editing " + SECTION_NAMES[section] + ". Changes autosave. Ask an agent on the right to draft text, then add its reply here."
    : "Select an asset on the left, or use a section’s + button. Ask an agent on the right to draft content for you.";
  document.getElementById("deleteAssetBtn").disabled = !asset;
  document.getElementById("downloadMdBtn").disabled = !asset;
  document.getElementById("relBtn").disabled = !asset || section !== "characters";
  document.getElementById("formatChatLogBtn").disabled = !asset || section !== "chatLogs";
  document.getElementById("transcriptPreview").hidden = true;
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
}

function renderChat() {
  const transcript = document.getElementById("chatTranscript");
  transcript.innerHTML = "";
  for (const message of chatMessages) {
    const bubble = document.createElement("div");
    bubble.className = "bubble " + message.role;
    bubble.textContent = message.text;
    if (message.role === "assistant") {
      const insert = document.createElement("button");
      insert.textContent = "Add reply to this asset";
      insert.title = getActiveAsset()
        ? "Append this reply to the selected asset"
        : "No asset is selected; this will create a Chat Log";
      insert.addEventListener("click", () => insertReply(message.text));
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

function renderAll() {
  renderProjects();
  renderAssetTree();
  renderEditor();
  renderAgents();
  renderChat();
  const mapContainer = document.getElementById("mapContainer");
  if (!mapContainer.hidden) renderRelationshipMap(mapContainer);
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveState();
    setStatus("Saved");
  }, 300);
}

function insertReply(text) {
  let asset = getActiveAsset();
  if (!asset) {
    asset = addAsset("chatLogs");
  }
  asset.body = (asset.body ? asset.body + "\n\n" : "") + text;
  asset.updatedAt = new Date().toISOString();
  saveState();
  renderAll();
  setStatus("Saved");
}

async function sendChat() {
  const input = document.getElementById("chatInput");
  const message = input.value.trim();
  if (!message || chatThinking) return;
  chatMessages.push({ role: "user", text: message });
  renderChat();
  input.value = "";
  chatThinking = true;
  renderChat();
  setStatus("Thinking...");
  try {
    const result = await callAI(selectedAgentId, message);
    chatThinking = false;
    renderChat();
    chatMessages.push({ role: "assistant", text: result.text });
    renderChat();
    setStatus("Answered via " + result.providerName);
  } catch (error) {
    chatThinking = false;
    chatMessages.push({ role: "error", text: error.message || "AI request failed." });
    renderChat();
    setStatus(error.message || "Error: AI request failed");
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
