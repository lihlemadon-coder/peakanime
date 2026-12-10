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

function exportProjectJson() {
  const project = getActiveProject();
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
      const required = ["storyBible", "world", "characters", "episodes", "fights", "chatLogs"];
      for (const section of required) if (!Array.isArray(project.assets[section])) project.assets[section] = [];
      const existing = state.projects.findIndex(item => item.id === project.id);
      if (existing >= 0) state.projects[existing] = project;
      else state.projects.push(project);
      state.activeProjectId = project.id;
      state.activeAssetId = null;
      saveState();
      renderAll();
      setStatus("Saved");
    } catch (error) {
      setStatus("Error: invalid project JSON");
    }
  };
  reader.readAsText(file);
}
