const STORAGE_KEY = "storyarchitect.v1";
const ASSET_SECTIONS = ["storyBible", "world", "characters", "episodes", "scenePackets", "storyboards", "fights", "chatLogs"];

const state = {
  version: 1,
  projects: [],
  activeProjectId: null,
  activeAssetId: null
};

var storyMemory = {
  projectId: null,
  seedIdea: "",
  storyBible: [],
  characters: []
};

window.storyMemory = storyMemory;

function refreshStoryMemory() {
  const project = getActiveProject();
  storyMemory = project ? {
    projectId: project.id,
    seedIdea: project.seedIdea || "",
    storyBible: project.assets.storyBible.map(asset => ({ ...asset })),
    characters: project.assets.characters.map(asset => ({ ...asset }))
  } : {
    projectId: null,
    seedIdea: "",
    storyBible: [],
    characters: []
  };
  window.storyMemory = storyMemory;
  return storyMemory;
}

function collectContinuityFindings(project) {
  if (!project || !project.assets) return [];
  const findings = [];
  const characters = Array.isArray(project.assets.characters) ? project.assets.characters : [];
  const characterNames = new Map();
  for (const character of characters) {
    if (!character || typeof character !== "object") continue;
    const key = String(character.title || "").trim().toLowerCase();
    if (!key) continue;
    if (characterNames.has(key)) {
      findings.push({ severity: "warning", title: "Duplicate character name", detail: '"' + character.title + '" appears more than once.', assetId: character.id });
    } else {
      characterNames.set(key, character);
    }
  }
  const relationshipTypes = new Set(["family", "ally", "enemy", "mentor"]);
  for (const character of characters) {
    if (!character || typeof character !== "object") continue;
    for (const rawLine of String(character.body || "").split(/\r?\n/)) {
      const line = rawLine.replace(/^[\s>*\-•]+/, "").replace(/\*\*/g, "");
      const relationship = line.match(/\bREL\s*:\s*(.+?)\s*\|\s*([^|]+)\s*$/i);
      if (!relationship) continue;
      const targetName = relationship[1].trim().toLowerCase();
      const type = relationship[2].trim().toLowerCase();
      if (!characterNames.has(targetName)) {
        findings.push({ severity: "warning", title: "Relationship target missing", detail: character.title + " refers to " + relationship[1].trim() + ", but that character does not exist.", assetId: character.id });
      } else if (!relationshipTypes.has(type)) {
        findings.push({ severity: "warning", title: "Unknown relationship type", detail: character.title + " uses relationship type " + type + ". Use family, ally, enemy, or mentor.", assetId: character.id });
      } else if (targetName === character.title.trim().toLowerCase()) {
        findings.push({ severity: "warning", title: "Self relationship", detail: character.title + " points a relationship back to itself.", assetId: character.id });
      }
    }
  }
  const assetsById = new Map();
  for (const assets of Object.values(project.assets)) {
    for (const asset of Array.isArray(assets) ? assets : []) {
      if (asset && typeof asset === "object" && asset.id) assetsById.set(asset.id, asset);
    }
  }
  for (const [section, assets] of Object.entries(project.assets)) {
    for (const asset of Array.isArray(assets) ? assets : []) {
      if (!asset || typeof asset !== "object") continue;
      if (asset.sourceAssetId && !assetsById.has(asset.sourceAssetId)) {
        findings.push({ severity: "warning", title: "Generated source missing", detail: asset.title + " points to an asset that no longer exists.", assetId: asset.id });
      }
      if (section === "storyboards") {
        try {
          const storyboard = JSON.parse(asset.body);
          if (!Array.isArray(storyboard.panels) || storyboard.panels.length !== 6) {
            findings.push({ severity: "warning", title: "Storyboard is incomplete", detail: asset.title + " should contain exactly six panels.", assetId: asset.id });
          }
          if (storyboard.sourceAssetId && !assetsById.has(storyboard.sourceAssetId)) {
            findings.push({ severity: "warning", title: "Storyboard source missing", detail: asset.title + " refers to an episode that no longer exists.", assetId: asset.id });
          }
        } catch (error) {
          findings.push({ severity: "warning", title: "Storyboard data is invalid", detail: asset.title + " cannot be read as storyboard data.", assetId: asset.id });
        }
      }
    }
  }
  for (const image of Array.isArray(project.images) ? project.images : []) {
    if (!image || typeof image !== "object") continue;
    if (image.sourceAssetId && !assetsById.has(image.sourceAssetId)) {
      findings.push({ severity: "warning", title: "Image source missing", detail: image.title + " points to an asset that no longer exists.", assetId: image.id });
    }
  }
  return findings;
}

function uid(prefix) {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.version === 1 && Array.isArray(parsed.projects)) {
        Object.assign(state, parsed);
      }
    }
  } catch (error) {
    setStatus("Saved projects could not be loaded. Your browser data was left unchanged.", "error");
  }
  state.projects = state.projects.filter(project => project && typeof project === "object");
  for (const project of state.projects) ensureProjectSections(project);
  if (!state.projects.length) createProject("My Story");
  if (!state.activeProjectId || !getActiveProject()) state.activeProjectId = state.projects[0].id;
  if (!getActiveAsset()) state.activeAssetId = null;
  refreshStoryMemory();
}

function saveState() {
  for (const project of state.projects) {
    ensureProjectSections(project);
    project.continuityFindings = collectContinuityFindings(project);
  }
  refreshStoryMemory();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    setStatus("Browser storage is full. Export a backup and remove unused assets.", "error");
    return false;
  }
}

function ensureProjectSections(project) {
  if (!project || typeof project !== "object") return;
  if (!project.assets || typeof project.assets !== "object") project.assets = {};
  for (const section of ASSET_SECTIONS) {
    if (!Array.isArray(project.assets[section])) project.assets[section] = [];
  }
  for (const [section, assets] of Object.entries(project.assets)) {
    if (!Array.isArray(assets)) continue;
    const normalizedAssets = [];
    for (const asset of assets) {
      if (!asset || typeof asset !== "object") continue;
      if (typeof asset.id !== "string" || !asset.id) asset.id = uid("asset");
      if (typeof asset.title !== "string") asset.title = "Untitled " + (section === "characters" ? "Character" : "Asset");
      if (typeof asset.body !== "string") asset.body = "";
      if (typeof asset.updatedAt !== "string") asset.updatedAt = new Date().toISOString();
      normalizedAssets.push(asset);
    }
    project.assets[section] = normalizedAssets;
  }
  if (!Array.isArray(project.chatMessages)) project.chatMessages = [];
  else project.chatMessages = project.chatMessages.filter(message => message && typeof message === "object");
  if (!Array.isArray(project.images)) project.images = [];
  else project.images = project.images.filter(image => image && typeof image === "object");
  if (!Array.isArray(project.continuityFindings)) project.continuityFindings = [];
  else project.continuityFindings = project.continuityFindings.filter(finding => finding && typeof finding === "object");
  if (!Array.isArray(project.continuityReviews)) project.continuityReviews = [];
  else project.continuityReviews = project.continuityReviews.filter(review => review && typeof review === "object");
  if (!Array.isArray(project.pendingChanges)) project.pendingChanges = [];
  else project.pendingChanges = project.pendingChanges.filter(change => change && typeof change === "object");
}

function createProject(title) {
  const project = {
    id: uid("project"),
    title: title || "Untitled Project",
    seedIdea: "",
    createdAt: new Date().toISOString(),
    chatMessages: [],
    images: [],
    continuityFindings: [],
    continuityReviews: [],
    pendingChanges: [],
    assets: {
      storyBible: [],
      world: [],
      characters: [],
      episodes: [],
      scenePackets: [],
      storyboards: [],
      fights: [],
      chatLogs: []
    }
  };
  state.projects.push(project);
  state.activeProjectId = project.id;
  state.activeAssetId = null;
  saveState();
  return project;
}

function deleteActiveProject() {
  const index = state.projects.findIndex(project => project.id === state.activeProjectId);
  if (index >= 0) state.projects.splice(index, 1);
  state.activeProjectId = state.projects.length ? state.projects[0].id : null;
  state.activeAssetId = null;
  if (!state.projects.length) createProject("My Story");
  saveState();
}

function getActiveProject() {
  return state.projects.find(project => project.id === state.activeProjectId) || null;
}

function getActiveAsset() {
  const project = getActiveProject();
  if (!project) return null;
  for (const section of Object.keys(project.assets)) {
    const asset = project.assets[section].find(item => item.id === state.activeAssetId);
    if (asset) return asset;
  }
  return null;
}

function addAsset(section, title) {
  const project = getActiveProject();
  if (!project) return null;
  const labels = {
    storyBible: "Story Bible", world: "World", characters: "Character",
    episodes: "Episode", scenePackets: "Scene Packet", storyboards: "Storyboard", fights: "Fight", chatLogs: "Chat Log"
  };
  const asset = {
    id: uid("asset"),
    title: title || "New " + (labels[section] || "Asset"),
    body: "",
    updatedAt: new Date().toISOString()
  };
  project.assets[section].push(asset);
  state.activeAssetId = asset.id;
  saveState();
  return asset;
}

function deleteAsset(assetId) {
  const project = getActiveProject();
  if (!project) return;
  for (const section of Object.keys(project.assets)) {
    const index = project.assets[section].findIndex(asset => asset.id === assetId);
    if (index >= 0) {
      project.assets[section].splice(index, 1);
      if (state.activeAssetId === assetId) state.activeAssetId = null;
      saveState();
      return;
    }
  }
}
