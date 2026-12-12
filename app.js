var appMode = "guided";
let guidedGenerating = false;
let quickCreateGenerating = false;
let quickCreateStoryboardId = null;
let quickCreateProjectId = null;
let quickCreateSaved = true;

function readModePreference() {
  try {
    const requestedMode = new URLSearchParams(window.location.search).get("mode");
    if (["guided", "quick", "pro"].includes(requestedMode)) return requestedMode;
    const savedMode = localStorage.getItem("sa_mode");
    return ["guided", "quick", "pro"].includes(savedMode) ? savedMode : "guided";
  } catch (error) {
    return "guided";
  }
}

function setAppMode(mode, persist) {
  appMode = ["guided", "quick", "pro"].includes(mode) ? mode : "guided";
  document.body.dataset.mode = appMode;
  document.getElementById("appShell").setAttribute("aria-hidden", String(appMode !== "pro"));
  document.getElementById("mobileWorkspaceNav").setAttribute("aria-hidden", String(appMode !== "pro"));
  document.getElementById("guidedApp").hidden = appMode !== "guided";
  document.getElementById("quickCreateApp").hidden = appMode !== "quick";
  document.getElementById("guidedModeBtn").setAttribute("aria-pressed", String(appMode === "guided"));
  document.getElementById("quickModeBtn").setAttribute("aria-pressed", String(appMode === "quick"));
  document.getElementById("proModeBtn").setAttribute("aria-pressed", String(appMode === "pro"));
  if (appMode === "guided") hydrateGuidedDraft();
  if (appMode === "quick") hydrateQuickCreateDraft();
  if (persist) {
    try {
      localStorage.setItem("sa_mode", appMode);
    } catch (error) {
      setStatus("Workspace mode could not be remembered, but this session will continue.", "error");
    }
  }
}

function hydrateQuickCreateDraft() {
  const project = getActiveProject();
  if (!project) return;
  const input = document.getElementById("quickCreateIdea");
  if (quickCreateProjectId !== project.id) {
    quickCreateProjectId = project.id;
    quickCreateStoryboardId = null;
    let requestedIdea = "";
    try {
      requestedIdea = sessionStorage.getItem("sa_quick_create_idea") || "";
      sessionStorage.removeItem("sa_quick_create_idea");
    } catch (error) {
      setStatus("The homepage idea could not be loaded from browser storage. Enter it again to continue.", "error");
    }
    input.value = requestedIdea ? requestedIdea.slice(0, 4000) : project.seedIdea || "";
    document.getElementById("quickCreateStart").hidden = false;
    document.getElementById("quickCreateProgress").hidden = true;
    document.getElementById("quickCreateComplete").hidden = true;
    for (const item of document.getElementById("quickCreateProgress").children) {
      item.classList.remove("active", "done");
      item.removeAttribute("aria-current");
    }
    const imageButton = document.getElementById("quickCreateImageBtn");
    imageButton.disabled = false;
  }
}

function hydrateGuidedDraft() {
  const project = getActiveProject();
  if (!project) return;
  const history = document.getElementById("guidedHistory");
  if (history && history.dataset.projectId !== project.id) {
    history.replaceChildren();
    history.dataset.projectId = project.id;
  }
  const idea = document.getElementById("guidedIdea");
  const conflict = document.getElementById("guidedConflict");
  if (idea && idea.dataset.projectId !== project.id) {
    idea.value = project.seedIdea || "";
    idea.dataset.projectId = project.id;
  }
  const slots = document.getElementById("guidedCharacterSlots");
  const characters = Array.isArray(project.assets.characters) ? project.assets.characters : [];
  if (slots && slots.dataset.projectId !== project.id) {
    slots.dataset.projectId = project.id;
    if (characters.length) renderGuidedCharacterSlots(characters);
    else slots.replaceChildren();
  }
  const conflictAsset = project.assets.storyBible.find(asset => asset.title === "Main Conflict");
  if (conflict && conflict.dataset.projectId !== project.id) {
    conflict.value = conflictAsset ? conflictAsset.body || "" : "";
    conflict.dataset.projectId = project.id;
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
    setStatus("AI provider preference could not be loaded. Puter is selected for this session.", "error");
  }
  select.value = providerId;
  select.addEventListener("change", () => {
    try {
      localStorage.setItem("sa_provider", select.value);
      setStatus("AI Provider set to " + AI_PROVIDERS[select.value].name + ".");
    } catch (error) {
      setStatus("AI provider preference could not be saved.", "error");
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

function upsertGuidedAsset(section, title, body) {
  const project = getActiveProject();
  let asset = project.assets[section].find(item => item.title === title);
  if (!asset) {
    asset = { id: uid("asset"), title, body: "", updatedAt: new Date().toISOString() };
    project.assets[section].push(asset);
  }
  asset.body = body;
  asset.updatedAt = new Date().toISOString();
  return asset;
}

function createGuidedCharacterSlot(name, profile, assetId) {
  const card = document.createElement("article");
  card.className = "guided-character-slot";
  if (assetId) card.dataset.assetId = assetId;
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "guided-character-name";
  nameInput.value = name || "";
  nameInput.placeholder = "Character name";
  nameInput.setAttribute("aria-label", "Character name");
  const profileInput = document.createElement("textarea");
  profileInput.className = "guided-character-profile";
  profileInput.value = profile || "";
  profileInput.placeholder = "Add appearance, goals, personality, or other details...";
  profileInput.setAttribute("aria-label", "Character profile");
  const nameLabel = document.createElement("label");
  nameLabel.textContent = "Name";
  nameLabel.appendChild(nameInput);
  const profileLabel = document.createElement("label");
  profileLabel.textContent = "Character details";
  profileLabel.appendChild(profileInput);
  card.append(nameLabel, profileLabel);
  return card;
}

function renderGuidedCharacterSlots(characters) {
  const container = document.getElementById("guidedCharacterSlots");
  const project = getActiveProject();
  if (project) container.dataset.projectId = project.id;
  container.replaceChildren();
  for (const character of characters) {
    container.appendChild(createGuidedCharacterSlot(
      character.name || character.title,
      character.profile || character.body,
      character.id
    ));
  }
  const emptySlot = createGuidedCharacterSlot("", "");
  emptySlot.classList.add("guided-character-slot-empty");
  emptySlot.setAttribute("aria-label", "Optional new character");
  container.appendChild(emptySlot);
}

function addGuidedCharacterSlot() {
  const container = document.getElementById("guidedCharacterSlots");
  const availableSlot = Array.from(container.querySelectorAll(".guided-character-slot"))
    .find(slot => !slot.dataset.assetId &&
      !slot.querySelector(".guided-character-name").value.trim() &&
      !slot.querySelector(".guided-character-profile").value.trim());
  if (availableSlot) {
    availableSlot.querySelector(".guided-character-name").focus();
    return;
  }
  const slot = createGuidedCharacterSlot("", "");
  slot.classList.add("guided-character-slot-empty");
  container.appendChild(slot);
  slot.querySelector(".guided-character-name").focus();
}

function saveGuidedCharacters() {
  const project = getActiveProject();
  const slots = Array.from(document.querySelectorAll("#guidedCharacterSlots .guided-character-slot"));
  const representedAssets = new Set(slots.map(slot => slot.dataset.assetId).filter(Boolean));
  const names = new Set(project.assets.characters
    .filter(asset => !representedAssets.has(asset.id))
    .map(asset => String(asset.title || "").trim().toLowerCase()).filter(Boolean));
  const characters = [];
  for (const slot of slots) {
    const name = slot.querySelector(".guided-character-name").value.trim();
    const profile = slot.querySelector(".guided-character-profile").value.trim();
    if (!name && !profile && !slot.dataset.assetId) continue;
    if (!name || !profile) {
      setStatus("Each character needs a name and some character details.", "error");
      return;
    }
    if (names.has(name.toLowerCase())) {
      setStatus("Character names must be unique. Check the names and try again.", "error");
      return;
    }
    names.add(name.toLowerCase());
    let asset = slot.dataset.assetId
      ? project.assets.characters.find(item => item.id === slot.dataset.assetId)
      : null;
    if (!asset) asset = project.assets.characters.find(item => item.title.trim().toLowerCase() === name.toLowerCase());
    if (!asset) {
      asset = { id: uid("asset"), title: name, body: "", updatedAt: new Date().toISOString() };
      project.assets.characters.push(asset);
      slot.dataset.assetId = asset.id;
    }
    asset.title = name;
    asset.body = profile;
    asset.updatedAt = new Date().toISOString();
    characters.push(asset);
  }
  if (!characters.length) {
    setStatus("Add at least one character before continuing.", "error");
    return;
  }
  const saved = saveState();
  renderAll();
  addGuidedTurn("Character Forge", characters.map(character => character.title).join(", "));
  showGuidedStep(3);
  setStatus(saved ? "Characters saved. Your generated conflict is ready to review." :
    "Characters are ready, but browser storage is full. Export a backup.", saved ? undefined : "error");
}

function saveGuidedConflict() {
  const project = getActiveProject();
  const conflict = document.getElementById("guidedConflict").value.trim();
  if (!project || !conflict) {
    setStatus("Add a story conflict before finishing guided setup.", "error");
    document.getElementById("guidedConflict").focus();
    return;
  }
  upsertGuidedAsset("storyBible", "Main Conflict", conflict);
  const saved = saveState();
  renderAll();
  addGuidedTurn("Plot Architect", conflict);
  for (let index = 1; index <= 3; index++) {
    document.getElementById("guidedStep" + index).hidden = true;
    document.querySelector('[data-progress-step="' + index + '"]').classList.add("done");
  }
  document.getElementById("guidedComplete").hidden = false;
  setStatus(saved ? "Your world, characters, and conflict are saved." :
    "Your story is ready, but browser storage is full. Export a backup.", saved ? undefined : "error");
}

async function generateGuidedUniverse() {
  if (guidedGenerating) return;
  const input = document.getElementById("guidedIdea");
  const original = input.value.trim();
  const button = document.getElementById("generateStep1");
  if (!original) {
    setStatus("Add an answer before generating.");
    input.focus();
    return;
  }
  guidedGenerating = true;
  button.disabled = true;
  button.textContent = "Generating...";
  const project = getActiveProject();
  project.seedIdea = original;
  saveState();
  try {
    setStatus("World Smith is shaping the story foundation...");
    const worldResult = await callAI("worldSmith", [
      "Create a story foundation and a setting that fit this idea.",
      "Return only JSON: {\"foundation\":\"premise, tone, and key story questions\",\"world\":\"setting, culture, and story-relevant rules\"}.",
      "Idea: " + original
    ].join("\n\n"));
    const worldDraft = parseStructuredReply(worldResult.text);
    if (!isNonEmptyText(worldDraft.foundation) || !isNonEmptyText(worldDraft.world)) {
      throw new Error("The World Smith reply was not in the expected format.");
    }

    setStatus("Character Forge is creating the starting cast...");
    const existingNames = project.assets.characters.map(character => character.title).join(", ") || "none";
    const characterResult = await callAI("characterForge", [
      "Create exactly three distinct characters for this story: one protagonist, one supporting character, and one antagonist. Heroes and villains both belong in Character Forge.",
      "Return only JSON: {\"characters\":[{\"name\":\"...\",\"profile\":\"...\"}]}. Give each a role, goal, personality, and connection to the premise.",
      "Avoid these existing character names: " + existingNames,
      "Idea: " + original,
      "Story foundation: " + worldDraft.foundation,
      "World: " + worldDraft.world
    ].join("\n\n"));
    const characters = validateCharacterDrafts(parseStructuredReply(characterResult.text), 3, 3);
    const lowerExistingNames = new Set(project.assets.characters.map(character => character.title.trim().toLowerCase()));
    if (characters.some(character => lowerExistingNames.has(character.name.toLowerCase()))) {
      throw new Error("The character reply reused an existing character name.");
    }

    setStatus("Plot Architect is building the central conflict...");
    const conflictResult = await callAI("plotArchitect", [
      "Create a clear central conflict with opposing forces, escalating stakes, and consequences, grounded in this story.",
      "Idea: " + original,
      "Story foundation: " + worldDraft.foundation,
      "World: " + worldDraft.world,
      "Characters: " + characters.map(character => character.name + " — " + character.profile).join("\n")
    ].join("\n\n"));
    const conflict = conflictResult.text.trim();
    if (!conflict) throw new Error("Plot Architect returned no conflict.");
    if (state.activeProjectId !== project.id) {
      throw new Error("The active project changed before the story universe could be saved.");
    }

    project.seedIdea = original;
    upsertGuidedAsset("storyBible", "Core Idea",
      "## Original idea\n" + original + "\n\n## Story foundation\n" + worldDraft.foundation);
    upsertGuidedAsset("world", "World", worldDraft.world);
    const savedCharacters = characters.map(character =>
      upsertGuidedAsset("characters", character.name, character.profile));
    upsertGuidedAsset("storyBible", "Main Conflict", conflict);
    const saved = saveState();
    renderGuidedCharacterSlots(savedCharacters);
    document.getElementById("guidedConflict").value = conflict;
    addGuidedTurn("Your idea", original);
    addGuidedTurn("World Smith", worldDraft.foundation);
    addGuidedTurn("Character Forge", characters.map(character => character.name).join(", "));
    addGuidedTurn("Plot Architect", conflict);
    renderAll();
    showGuidedStep(2);
    setStatus(saved ? "Your world, three characters, and conflict are ready to customize." :
      "Your story is ready, but browser storage is full. Export a backup.", saved ? undefined : "error");
  } catch (error) {
    console.error("Guided story generation failed.", error);
    setStatus(friendlyErrorMessage(error, "guided"), "error");
  } finally {
    guidedGenerating = false;
    button.disabled = false;
    button.textContent = "✦ Generate my story universe";
  }
}

function upsertQuickCreateAsset(project, section, key, title, body, sourceAssetId, generatedBy) {
  let asset = project.assets[section].find(item => item.quickCreateKey === key);
  if (!asset) {
    asset = { id: uid("asset"), title, body: "", updatedAt: new Date().toISOString() };
    project.assets[section].push(asset);
  }
  asset.title = title;
  asset.body = body;
  asset.sourceAssetId = sourceAssetId || null;
  asset.generatedBy = generatedBy;
  asset.quickCreateKey = key;
  asset.updatedAt = new Date().toISOString();
  return asset;
}

function saveQuickCreateProgress(project) {
  if (state.activeProjectId !== project.id) {
    throw new Error("The active project changed before Quick Create could save its results.");
  }
  const saved = saveState();
  quickCreateSaved = saved;
  renderAll();
  return saved;
}

function setQuickCreatePhase(activePhase) {
  const progress = document.getElementById("quickCreateProgress");
  progress.hidden = false;
  for (const [index, item] of Array.from(progress.children).entries()) {
    item.classList.toggle("active", index === activePhase);
    item.classList.toggle("done", index < activePhase);
    if (index === activePhase) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  }
}

async function generateQuickCreateStory() {
  if (quickCreateGenerating) return;
  const input = document.getElementById("quickCreateIdea");
  const original = input.value.trim();
  const button = document.getElementById("quickCreateRunBtn");
  if (!original) {
    setStatus("Add an idea before creating your story.");
    input.focus();
    return;
  }

  const project = getActiveProject();
  if (!project) {
    setStatus("Create or select a project before starting Quick Create.", "error");
    return;
  }
  quickCreateGenerating = true;
  quickCreateProjectId = project.id;
  button.disabled = true;
  button.textContent = "Creating your story...";
  document.getElementById("quickCreateStart").hidden = true;
  document.getElementById("quickCreateComplete").hidden = true;
  const progress = document.getElementById("quickCreateProgress");
  progress.hidden = false;
  for (const item of progress.children) {
    item.classList.remove("active", "done");
    item.removeAttribute("aria-current");
  }
  project.seedIdea = original;

  try {
    quickCreateSaved = saveState();
    setQuickCreatePhase(0);
    setStatus("Creating the story foundation and world...");
    const worldResult = await callAI("worldSmith", [
      "Turn the user's idea into a vivid but concise story foundation and setting.",
      "Return only JSON: {\"foundation\":\"premise, tone, and central story promise\",\"world\":\"setting, culture, and only the rules needed for this story\"}.",
      "Idea: " + original
    ].join("\n\n"));
    const worldDraft = parseStructuredReply(worldResult.text);
    if (!isNonEmptyText(worldDraft.foundation) || !isNonEmptyText(worldDraft.world)) {
      throw new Error("The world reply was not in the expected format.");
    }
    if (state.activeProjectId !== project.id) throw new Error("The active project changed during Quick Create.");
    const foundation = upsertQuickCreateAsset(project, "storyBible", "foundation", "Quick Create: Story Foundation",
      "## Original idea\n" + original + "\n\n## Story foundation\n" + worldDraft.foundation,
      null, "worldSmith");
    upsertQuickCreateAsset(project, "world", "world", "Quick Create: World", worldDraft.world,
      foundation.id, "worldSmith");
    saveQuickCreateProgress(project);

    setQuickCreatePhase(1);
    setStatus("Creating the main characters...");
    const existingNames = project.assets.characters
      .filter(character => !character.quickCreateKey)
      .map(character => character.title).join(", ") || "none";
    const characterResult = await callAI("characterForge", [
      "Create exactly three memorable characters: a protagonist, a supporting character, and an antagonist. Each needs a name, story role, visual appearance, goal, personality, flaw, and connection to the premise.",
      "Return only JSON: {\"characters\":[{\"name\":\"...\",\"profile\":\"...\"}]}.",
      "Avoid these existing character names: " + existingNames,
      "Idea: " + original,
      "Story foundation: " + worldDraft.foundation,
      "World: " + worldDraft.world
    ].join("\n\n"));
    const characters = validateCharacterDrafts(parseStructuredReply(characterResult.text), 3, 3);
    const existingCharacterNames = new Set(project.assets.characters
      .filter(character => !character.quickCreateKey)
      .map(character => String(character.title || "").trim().toLowerCase()));
    const generatedCharacterNames = characters.map(character => character.name.trim().toLowerCase());
    if (new Set(generatedCharacterNames).size !== generatedCharacterNames.length ||
        generatedCharacterNames.some(name => existingCharacterNames.has(name))) {
      throw new Error("The character reply repeated a name from this story or project.");
    }
    if (state.activeProjectId !== project.id) throw new Error("The active project changed during Quick Create.");
    characters.forEach((character, index) => {
      upsertQuickCreateAsset(project, "characters", "character-" + index,
        "Quick Create: " + character.name.trim(), character.profile.trim(), foundation.id, "characterForge");
    });
    saveQuickCreateProgress(project);

    setQuickCreatePhase(2);
    setStatus("Writing the central conflict and opening episode...");
    const plotResult = await callAI("plotArchitect", [
      "Create a compelling central conflict and a short opening-episode screenplay for this story.",
      "The screenplay should have a title and 3-5 concise scenes, use INT./EXT. scene headings, present-tense action, and CHARACTER NAMES before dialogue. Make the conflict visible and end on a clear hook.",
      "Return only JSON: {\"conflict\":\"central conflict and stakes\",\"episodeTitle\":\"...\",\"screenplay\":\"formatted screenplay\"}.",
      "Idea: " + original,
      "Foundation: " + worldDraft.foundation,
      "World: " + worldDraft.world,
      "Characters: " + characters.map(character => character.name + ": " + character.profile).join("\n")
    ].join("\n\n"));
    const plotDraft = parseStructuredReply(plotResult.text);
    if (!isNonEmptyText(plotDraft.conflict) || !isNonEmptyText(plotDraft.episodeTitle) ||
        !isNonEmptyText(plotDraft.screenplay)) {
      throw new Error("The episode reply was not in the expected format.");
    }
    if (state.activeProjectId !== project.id) throw new Error("The active project changed during Quick Create.");
    upsertQuickCreateAsset(project, "storyBible", "conflict", "Quick Create: Main Conflict",
      plotDraft.conflict.trim(), foundation.id, "plotArchitect");
    const episode = upsertQuickCreateAsset(project, "episodes", "episode", "Quick Create: " + plotDraft.episodeTitle.trim(),
      plotDraft.screenplay.trim(), foundation.id, "plotArchitect");
    saveQuickCreateProgress(project);

    setQuickCreatePhase(3);
    setStatus("Turning the episode into six image-ready panels...");
    const storyboardResult = await callAI("scriptWriter", [
      "Convert this screenplay into exactly six sequential comic storyboard panels.",
      "Return only JSON: {\"panels\":[{\"visualDescription\":\"...\",\"dialogue\":\"...\",\"imagePrompt\":\"...\"}]}.",
      "Every panel needs a clear composition and a vivid standalone image prompt. Keep dialogue faithful to the screenplay. Use an empty string when a panel has no dialogue.",
      "Screenplay title: " + episode.title,
      "Screenplay:\n" + episode.body.slice(0, 18000)
    ].join("\n\n"));
    const panels = validateStoryboardReply(parseStructuredReply(storyboardResult.text));
    if (state.activeProjectId !== project.id) throw new Error("The active project changed during Quick Create.");
    const existingStoryboard = project.assets.storyboards.find(asset => asset.quickCreateKey === "storyboard");
    if (existingStoryboard) {
      try {
        const oldPanels = JSON.parse(existingStoryboard.body).panels || [];
        panels.forEach((panel, index) => {
          if (oldPanels[index] && oldPanels[index].imageSrc) panel.imageSrc = oldPanels[index].imageSrc;
        });
      } catch (error) {
        console.warn("Previous Quick Create storyboard images could not be retained.", error);
      }
    }
    const storyboardData = {
      sourceTitle: episode.title,
      sourceAssetId: episode.id,
      panels
    };
    const storyboard = upsertQuickCreateAsset(project, "storyboards", "storyboard",
      "Quick Create: " + plotDraft.episodeTitle.trim() + " Storyboard",
      JSON.stringify(storyboardData, null, 2), episode.id, "scriptWriter");
    quickCreateStoryboardId = storyboard.id;
    state.activeAssetId = storyboard.id;
    saveQuickCreateProgress(project);
    setQuickCreatePhase(4);
    document.getElementById("quickCreateComplete").hidden = false;
    const imageButton = document.getElementById("quickCreateImageBtn");
    imageButton.disabled = !quickCreateSaved;
    imageButton.title = quickCreateSaved
      ? "Open Image Studio with the first storyboard panel selected"
      : "Image Studio cannot load this project until it has been saved";
    setStatus(quickCreateSaved
      ? "Your story and six image prompts are ready. No images have been generated."
      : "Your story is ready for this session, but browser storage is full. Export a backup before leaving.", quickCreateSaved ? undefined : "error");
  } catch (error) {
    console.error("Quick Create failed.", error);
    document.getElementById("quickCreateStart").hidden = false;
    setStatus(friendlyErrorMessage(error, "quickCreate"), "error");
  } finally {
    quickCreateGenerating = false;
    button.disabled = false;
    button.textContent = "✦ Create my story";
  }
}

function openQuickCreateStoryboard() {
  if (quickCreateStoryboardId) state.activeAssetId = quickCreateStoryboardId;
  renderAll();
  setWorkspacePanel("editor");
  setAppMode("pro", true);
  setStatus("Your Quick Create storyboard is ready to review.");
}

function resetQuickCreate() {
  document.getElementById("quickCreateIdea").value = "";
  document.getElementById("quickCreateStart").hidden = false;
  document.getElementById("quickCreateProgress").hidden = true;
  document.getElementById("quickCreateComplete").hidden = true;
  for (const item of document.getElementById("quickCreateProgress").children) {
    item.classList.remove("active", "done");
    item.removeAttribute("aria-current");
  }
  setStatus("Ready");
  quickCreateStoryboardId = null;
  document.getElementById("quickCreateIdea").focus();
}

function enterProWorkspace() {
  const project = getActiveProject();
  if (!project) return;
  let storyBibleAsset = project.assets.storyBible[0];
  if (!storyBibleAsset) storyBibleAsset = addAsset("storyBible", "Story Bible");
  state.activeAssetId = storyBibleAsset.id;
  saveState();
  renderAll();
  setWorkspacePanel("editor");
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

function toggleProjectSidebar() {
  const shell = document.getElementById("appShell");
  const collapsed = shell.classList.toggle("sidebar-collapsed");
  const button = document.getElementById("sidebarToggleBtn");
  button.setAttribute("aria-expanded", String(!collapsed));
  button.title = collapsed ? "Open the project sidebar" : "Collapse the project sidebar";
  button.setAttribute("aria-label", button.title);
  if (window.matchMedia("(max-width: 700px)").matches) {
    setWorkspacePanel(collapsed ? "editor" : "library");
  }
}

function setChatHelpCollapsed(collapsed, persist) {
  const panel = document.getElementById("chatHelpPanel");
  const toggle = document.getElementById("chatHelpToggleBtn");
  if (!panel || !toggle) return;
  panel.classList.toggle("collapsed", collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.textContent = collapsed ? "Show" : "Hide";
  toggle.title = collapsed ? "Show AI drafting help" : "Hide AI drafting help";
  if (persist) {
    try {
      localStorage.setItem("sa_chat_help_collapsed", String(collapsed));
    } catch (error) {
      setStatus("The help panel could not be remembered, but this session will continue.", "error");
    }
  }
}

function initializeChatHelp() {
  let collapsed = false;
  try {
    collapsed = localStorage.getItem("sa_chat_help_collapsed") === "true";
  } catch (error) {
    collapsed = false;
  }
  setChatHelpCollapsed(collapsed, false);
}

function initializeAutomationMode() {
  const select = document.getElementById("automationMode");
  if (!select) return;
  let savedMode = "auto";
  try {
    savedMode = localStorage.getItem("sa_automation_mode") === "review" ? "review" : "auto";
  } catch (error) {
    savedMode = "auto";
  }
  automationMode = savedMode;
  select.value = savedMode;
  select.addEventListener("change", () => {
    automationMode = select.value === "review" ? "review" : "auto";
    try {
      localStorage.setItem("sa_automation_mode", automationMode);
    } catch (error) {
      setStatus("Agent update mode could not be remembered, but this session will continue.", "error");
    }
    renderApprovalQueue();
    setStatus(automationMode === "review"
      ? "Connected agent changes will wait for your approval."
      : "Connected agent changes will save automatically.");
  });
}

function openHeaderReview() {
  setAppMode("pro", true);
  setWorkspacePanel("assistant");
  selectedAgentId = "reviewer";
  renderAgents();
  runProjectReview();
}

function projectHasImageSourceData(project) {
  if (!project) return false;
  if (String(project.seedIdea || "").trim()) return true;
  return Object.values(project.assets || {}).some(assets =>
    Array.isArray(assets) && assets.some(asset => String(asset.body || "").trim()));
}

function updateImageStudioAccess() {
  const button = document.getElementById("imageStudioBtn");
  const available = projectHasImageSourceData(getActiveProject());
  if (button) {
    button.disabled = !available;
    button.title = available
      ? "Open Image Studio and generate visuals from this project"
      : "Add a story idea or asset before opening Image Studio";
    button.setAttribute("aria-disabled", String(!available));
  }
  const healthButton = document.getElementById("healthBtn");
  if (healthButton) {
    healthButton.disabled = !available;
    healthButton.title = available
      ? "Open Project Health and inspect the dependency graph"
      : "Add a story idea or asset before opening Project Health";
    healthButton.setAttribute("aria-disabled", String(!available));
  }
}

function wireEvents() {
  document.getElementById("sidebarToggleBtn").addEventListener("click", toggleProjectSidebar);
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
    updateImageStudioAccess();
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
    document.getElementById("convertToComicBtn").hidden =
      !isScriptAsset(asset, getActiveAssetSection());
    scheduleSave();
    updateImageStudioAccess();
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
  document.getElementById("quickModeBtn").addEventListener("click", () => setAppMode("quick", true));
  document.getElementById("proModeBtn").addEventListener("click", () => setAppMode("pro", true));
  document.getElementById("helpFocusBtn").addEventListener("click", openWelcomeDialog);
  document.getElementById("headerReviewBtn").addEventListener("click", openHeaderReview);
  document.getElementById("imageStudioBtn").addEventListener("click", () => {
    if (!projectHasImageSourceData(getActiveProject())) return;
    window.location.href = "image-studio.html";
  });
  document.getElementById("healthBtn").addEventListener("click", () => {
    if (!projectHasImageSourceData(getActiveProject())) return;
    window.location.href = "project-health.html";
  });
  document.getElementById("chatHelpToggleBtn").addEventListener("click", () => {
    const panel = document.getElementById("chatHelpPanel");
    setChatHelpCollapsed(!panel.classList.contains("collapsed"), true);
  });
  document.getElementById("dismissWelcomeBtn").addEventListener("click", () => {
    document.getElementById("welcomeDialog").close();
  });
  document.getElementById("clanForm").addEventListener("submit", event => {
    event.preventDefault();
    const theme = document.getElementById("clanThemeInput").value.trim();
    if (!theme) {
      document.getElementById("clanThemeInput").focus();
      return;
    }
    document.getElementById("clanDialog").close();
    generateClanFaction(theme);
  });
  document.getElementById("cancelClanBtn").addEventListener("click", () => {
    document.getElementById("clanDialog").close();
  });
  document.getElementById("convertToComicBtn").addEventListener("click", convertActiveScriptToStoryboard);
  document.getElementById("buildScenePacketBtn").addEventListener("click", buildScenePacket);
  document.getElementById("regenerateConnectedBtn").addEventListener("click", () => {
    const asset = getActiveAsset();
    if (asset) regenerateConnectedAssets(asset.id);
  });
  for (const button of document.querySelectorAll("[data-workspace-panel]")) {
    button.addEventListener("click", () => setWorkspacePanel(button.dataset.workspacePanel));
  }
  document.getElementById("generateStep1").addEventListener("click", generateGuidedUniverse);
  document.getElementById("quickCreateRunBtn").addEventListener("click", generateQuickCreateStory);
  document.getElementById("quickCreateImageBtn").addEventListener("click", () => {
    if (projectHasImageSourceData(getActiveProject()) && quickCreateStoryboardId) {
      window.location.href = "image-studio.html?source=" +
        encodeURIComponent(quickCreateStoryboardId + "-panel-0");
    }
  });
  document.getElementById("quickCreateWorkspaceBtn").addEventListener("click", openQuickCreateStoryboard);
  document.getElementById("quickCreateAgainBtn").addEventListener("click", resetQuickCreate);
  document.getElementById("addGuidedCharacterBtn").addEventListener("click", addGuidedCharacterSlot);
  document.getElementById("saveGuidedCharactersBtn").addEventListener("click", saveGuidedCharacters);
  document.getElementById("saveGuidedConflictBtn").addEventListener("click", saveGuidedConflict);
  document.getElementById("enterProBtn").addEventListener("click", enterProWorkspace);
  document.getElementById("downloadJsonBtn").addEventListener("click", exportProjectJson);
  document.getElementById("reviewProjectBtn").addEventListener("click", () => runProjectReview());
  document.getElementById("closeReviewBtn").addEventListener("click", () => {
    document.getElementById("reviewDialog").close();
  });
  document.getElementById("saveReviewBtn").addEventListener("click", saveLatestProjectReview);
  document.getElementById("downloadReviewedProjectBtn").addEventListener("click", downloadReviewedProject);
  document.getElementById("importJsonInput").addEventListener("change", event => {
    importProjectJson(event.target.files[0]);
    event.target.value = "";
  });

  document.getElementById("agentSelect").addEventListener("change", event => {
    selectedAgentId = event.target.value;
    document.getElementById("reviewProjectBtn").hidden = selectedAgentId !== "reviewer";
    if (selectedAgentId === "reviewer") {
      setWorkspacePanel("assistant");
      runProjectReview();
      return;
    }
    setStatus("Selected " + AGENTS[selectedAgentId].name + ".");
  });
  document.getElementById("providerSettingsBtn").addEventListener("click", () => {
    try {
      for (const input of providerKeyFields()) {
        input.value = localStorage.getItem("sa_key_" + input.dataset.keyProvider) || "";
      }
    } catch (error) {
      setStatus("Provider settings could not be opened. Check browser storage and try again.", "error");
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
      setStatus("Provider keys could not be saved. Check browser storage and try again.", "error");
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
    try {
      await manualCopy(prompt);
      setStatus("Prompt copied.");
    } catch (error) {
      console.error("Prompt copy failed.", error);
      setStatus("The prompt could not be copied. Select the text and copy it manually.", "error");
    }
  });
}

function openWelcomeDialog() {
  const dialog = document.getElementById("welcomeDialog");
  if (!dialog.open) dialog.showModal();
}

function showWelcomeOnStartup() {
  try {
    if (localStorage.getItem("sa_welcome_seen") === "true") return;
    localStorage.setItem("sa_welcome_seen", "true");
  } catch (error) {
    setStatus("The welcome guide will appear again next time because browser storage is unavailable.", "error");
  }
  openWelcomeDialog();
}

function bootApp() {
  loadState();
  wireEvents();
  initializeProviderPreference();
  initializeChatHelp();
  initializeAutomationMode();
  renderAll();
  setAppMode(readModePreference(), false);
  setWorkspacePanel(getActiveAsset() ? "editor" : "library");
  hydrateGuidedDraft();
  updateMemoryStatus();
  showWelcomeOnStartup();
  const overlay = document.getElementById("bootOverlay");
  setTimeout(() => overlay.remove(), 1000);
}

bootApp();
