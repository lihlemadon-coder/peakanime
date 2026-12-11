function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type: type || "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportProjectJson(project) {
  if (!project || !project.id || !project.assets) project = getActiveProject();
  if (!project) return;
  const payload = JSON.stringify(project, null, 2);
  downloadFile(slug(project.title) + ".json", payload, "application/json");
  setStatus("Saved");
}

function importProjectJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const project = JSON.parse(reader.result);
      if (!project.id || !project.assets || project.version) throw new Error("Invalid project");
      if (!project.createdAt) project.createdAt = new Date().toISOString();
      if (!project.seedIdea) project.seedIdea = "";
      const required = ["storyBible", "world", "characters", "episodes", "scenePackets", "storyboards", "fights", "chatLogs"];
      for (const section of required) if (!Array.isArray(project.assets[section])) project.assets[section] = [];
      if (!Array.isArray(project.chatMessages)) project.chatMessages = [];
      if (!Array.isArray(project.images)) project.images = [];
      if (!Array.isArray(project.continuityFindings)) project.continuityFindings = [];
      if (!Array.isArray(project.continuityReviews)) project.continuityReviews = [];
      if (!Array.isArray(project.pendingChanges)) project.pendingChanges = [];
      const existing = state.projects.findIndex(item => item.id === project.id);
      if (existing >= 0) state.projects[existing] = project;
      else state.projects.push(project);
      state.activeProjectId = project.id;
      state.activeAssetId = null;
      const saved = saveState();
      renderAll();
      if (saved) setStatus("Project imported.");
      else setStatus("Project imported, but browser storage is full. Export a backup before leaving.", "error");
    } catch (error) {
      console.error("Project import failed.", error);
      setStatus("This file is not a valid Story Architect project. Choose a JSON project backup and try again.", "error");
    }
  };
  reader.onerror = () => {
    setStatus("The selected project file could not be read. Try choosing it again.", "error");
  };
  reader.readAsText(file);
}
