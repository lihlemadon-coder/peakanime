const STORAGE_KEY = "storyarchitect.v1";
const ASSET_SECTIONS = ["storyBible", "world", "characters", "episodes", "storyboards", "fights", "chatLogs"];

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
  if (!Array.isArray(project.chatMessages)) project.chatMessages = [];
  if (!Array.isArray(project.images)) project.images = [];
}

function createProject(title) {
  const project = {
    id: uid("project"),
    title: title || "Untitled Project",
    seedIdea: "",
    createdAt: new Date().toISOString(),
    chatMessages: [],
    images: [],
    assets: {
      storyBible: [],
      world: [],
      characters: [],
      episodes: [],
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
    episodes: "Episode", storyboards: "Storyboard", fights: "Fight", chatLogs: "Chat Log"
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
