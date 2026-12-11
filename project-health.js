const HEALTH_SECTIONS = {
  storyBible: "Story Bible",
  world: "World",
  characters: "Characters",
  episodes: "Episodes",
  scenePackets: "Scene Packets",
  storyboards: "Storyboards",
  fights: "Fights",
  chatLogs: "Chat Logs"
};

const HEALTH_COLORS = {
  seed: "#e7c77f",
  storyBible: "#9eb8ff",
  world: "#63db92",
  characters: "#c9a4ff",
  episodes: "#f2ad7c",
  storyboards: "#78d9df",
  fights: "#ff8d88",
  chatLogs: "#b8c1d6",
  image: "#b9e8d0"
};

function healthStatus(message, type) {
  const status = document.getElementById("healthCheckedAt");
  if (status) {
    status.textContent = message;
    status.classList.toggle("error", type === "error");
  }
}

function hasHealthData(project) {
  if (!project) return false;
  if (String(project.seedIdea || "").trim()) return true;
  return Object.values(project.assets || {}).some(assets =>
    Array.isArray(assets) && assets.some(asset => String(asset.body || "").trim()));
}

function healthAssetEntries(project) {
  const entries = [];
  for (const [section, assets] of Object.entries(project.assets || {})) {
    if (!Array.isArray(assets)) continue;
    for (const asset of assets) entries.push({
      id: asset.id,
      type: section,
      title: asset.title || "Untitled asset",
      body: String(asset.body || ""),
      updatedAt: asset.updatedAt,
      sourceAssetId: asset.sourceAssetId || null,
      generatedBy: asset.generatedBy || null
    });
  }
  for (const image of Array.isArray(project.images) ? project.images : []) entries.push({
    id: image.id,
    type: "image",
    title: image.title || "Generated image",
    body: String(image.prompt || ""),
    updatedAt: image.createdAt,
    sourceAssetId: image.sourceAssetId || null,
    generatedBy: "imageStudio"
  });
  return entries;
}

function storyboardSourceId(asset) {
  try {
    const data = JSON.parse(asset.body);
    return data.sourceAssetId || null;
  } catch (error) {
    return null;
  }
}

function healthNodeColor(type) {
  return HEALTH_COLORS[type] || "#93a1b8";
}

function buildHealthGraph(project) {
  const entries = healthAssetEntries(project);
  const nodes = [];
  const nodeById = new Map();
  if (String(project.seedIdea || "").trim()) {
    const seed = { id: "seed", type: "seed", title: "Core idea", depth: 0 };
    nodes.push(seed);
    nodeById.set(seed.id, seed);
  }
  for (const entry of entries) {
    const node = { ...entry, depth: 1 };
    nodes.push(node);
    nodeById.set(node.id, node);
  }
  const edges = [];
  const edgeKeys = new Set();
  const addEdge = (source, target, type, color, dashed) => {
    if (!nodeById.has(source) || !nodeById.has(target) || source === target) return;
    const key = source + "->" + target + ":" + type;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, type, color, dashed: Boolean(dashed) });
  };
  for (const node of nodes) {
    if (node.sourceAssetId) addEdge(node.sourceAssetId, node.id, "generated from", "#71809a", false);
    if (node.type === "storyboards") {
      const sourceId = storyboardSourceId(project.assets.storyboards.find(asset => asset.id === node.id) || {});
      if (sourceId) addEdge(sourceId, node.id, "illustrates", HEALTH_COLORS.storyboards, false);
    }
    if (node.id !== "seed" && !node.sourceAssetId && project.seedIdea) {
      addEdge("seed", node.id, "starts", HEALTH_COLORS.seed, false);
    }
  }
  const characters = entries.filter(entry => entry.type === "characters");
  const characterByName = new Map(characters.map(character => [character.title.trim().toLowerCase(), character]));
  for (const character of characters) {
    for (const rawLine of character.body.split(/\r?\n/)) {
      const line = rawLine.replace(/^[\s>*\-•]+/, "").replace(/\*\*/g, "");
      const match = line.match(/\bREL\s*:\s*(.+?)\s*\|\s*(family|ally|enemy|mentor)\b/i);
      const target = match && characterByName.get(match[1].trim().toLowerCase());
      if (!target) continue;
      addEdge(character.id, target.id, match[2].toLowerCase(), {
        family: "#58c785", ally: "#5b8cff", enemy: "#f06464", mentor: "#ba83f5"
      }[match[2].toLowerCase()], true);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of edges) {
      if (edge.dashed) continue;
      const source = nodeById.get(edge.source);
      const target = nodeById.get(edge.target);
      if (source && target && target.depth <= source.depth) {
        target.depth = source.depth + 1;
        changed = true;
      }
    }
  }
  return { nodes, edges };
}

function renderDependencyGraph(project) {
  const container = document.getElementById("dependencyGraph");
  const graph = buildHealthGraph(project);
  container.replaceChildren();
  if (!graph.nodes.length) {
    container.textContent = "No graph data yet.";
    return;
  }
  const namespace = "http://www.w3.org/2000/svg";
  const width = 1100;
  const maxDepth = Math.max(...graph.nodes.map(node => node.depth), 0);
  const height = Math.max(360, (maxDepth + 1) * 150);
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 " + width + " " + height);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Story dependency graph");
  const columns = new Map();
  for (const node of graph.nodes) {
    if (!columns.has(node.depth)) columns.set(node.depth, []);
    columns.get(node.depth).push(node);
  }
  const positions = new Map();
  for (const [depth, column] of columns) {
    const x = 100 + depth * Math.max(190, (width - 200) / Math.max(maxDepth, 1));
    column.forEach((node, index) => positions.set(node.id, {
      x,
      y: 70 + index * Math.min(110, (height - 110) / Math.max(column.length, 1))
    }));
  }
  for (const edge of graph.edges) {
    const start = positions.get(edge.source);
    const end = positions.get(edge.target);
    if (!start || !end) continue;
    const line = document.createElementNS(namespace, "line");
    line.setAttribute("x1", start.x);
    line.setAttribute("y1", start.y);
    line.setAttribute("x2", end.x);
    line.setAttribute("y2", end.y);
    line.setAttribute("stroke", edge.color || "#71809a");
    line.setAttribute("stroke-width", edge.dashed ? "3" : "2");
    if (edge.dashed) line.setAttribute("stroke-dasharray", "7 5");
    line.setAttribute("class", "health-graph-edge");
    const title = document.createElementNS(namespace, "title");
    title.textContent = edge.type;
    line.appendChild(title);
    svg.appendChild(line);
  }
  for (const node of graph.nodes) {
    const position = positions.get(node.id);
    const group = document.createElementNS(namespace, "g");
    const rect = document.createElementNS(namespace, "rect");
    rect.setAttribute("x", position.x - 70);
    rect.setAttribute("y", position.y - 28);
    rect.setAttribute("width", "140");
    rect.setAttribute("height", "56");
    rect.setAttribute("rx", "12");
    rect.setAttribute("fill", "#151d2b");
    rect.setAttribute("stroke", healthNodeColor(node.type));
    rect.setAttribute("class", "health-graph-node");
    const label = document.createElementNS(namespace, "text");
    label.setAttribute("x", position.x);
    label.setAttribute("y", position.y + 4);
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("class", "health-graph-label");
    label.textContent = node.title.length > 22 ? node.title.slice(0, 21) + "…" : node.title;
    group.append(rect, label);
    svg.appendChild(group);
  }
  container.appendChild(svg);
}

function renderHealth(project) {
  const checks = [];
  const assets = project.assets || {};
  const addCheck = (status, title, detail) => checks.push({ status, title, detail });
  const continuityFindings = Array.isArray(project.continuityFindings) && project.continuityFindings.length
    ? project.continuityFindings
    : collectContinuityFindings(project);
  if (!String(project.seedIdea || "").trim()) addCheck("warning", "Core idea missing", "Generate or enter a project premise.");
  if (!assets.world.length) addCheck("warning", "World is empty", "World Smith has no setting notes to ground the story.");
  if (!assets.characters.length) addCheck("warning", "Characters are missing", "Character Forge should create at least a protagonist and an opposing force.");
  if (!assets.episodes.length) addCheck("warning", "No episodes yet", "Plot Architect or Script Writer can create the first episode.");
  if (assets.episodes.length && !assets.scenePackets.length) addCheck("warning", "No scene packets yet", "Build a scene packet to bundle cast, locations, dialogue, fights, props, and panels.");
  if (assets.episodes.length && !assets.fights.length) addCheck("warning", "No fight choreography", "Fight Choreographer can turn an episode conflict into a fight plan.");
  let panelsWithoutImages = 0;
  for (const storyboard of assets.storyboards) {
    try {
      const data = JSON.parse(storyboard.body);
      panelsWithoutImages += (data.panels || []).filter(panel => !/^https?:\/\//i.test(panel.imageSrc || "") && !/^data:image\//i.test(panel.imageSrc || "")).length;
    } catch (error) {
      panelsWithoutImages++;
    }
  }
  if (assets.episodes.length && !assets.storyboards.length) addCheck("warning", "No storyboard plan", "Convert an episode into six visual panels.");
  if (panelsWithoutImages) addCheck("warning", panelsWithoutImages + " storyboard panel(s) lack images", "Open Image Studio or draw the missing panels.");
  const all = healthAssetEntries(project);
  const stale = all.filter(asset => asset.sourceAssetId && asset.updatedAt && all.some(source => source.id === asset.sourceAssetId && source.updatedAt && source.updatedAt > asset.updatedAt));
  if (stale.length) addCheck("warning", stale.length + " generated asset(s) may be stale", "A source asset changed after its dependent asset was generated.");
  for (const finding of continuityFindings.slice(0, 8)) addCheck(finding.severity || "warning", finding.title, finding.detail);
  if (!checks.length) addCheck("good", "Project foundation looks healthy", "No missing or stale dependencies were detected.");
  const container = document.getElementById("healthChecks");
  container.replaceChildren();
  for (const check of checks) {
    const card = document.createElement("article");
    card.className = "health-check " + check.status;
    const mark = document.createElement("span");
    mark.className = "health-check-mark";
    mark.textContent = check.status === "good" ? "✓" : "!";
    const copy = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = check.title;
    const detail = document.createElement("p");
    detail.textContent = check.detail;
    copy.append(title, detail);
    card.append(mark, copy);
    container.appendChild(card);
  }
  const total = all.length;
  document.getElementById("healthSummary").textContent = total + " connected node(s) · " + checks.length + " health check(s)";
}

function buildSemanticReviewSnapshot(project) {
  const sections = [];
  if (String(project.seedIdea || "").trim()) sections.push("PROJECT IDEA:\n" + project.seedIdea);
  for (const [section, assets] of Object.entries(project.assets || {})) {
    for (const asset of Array.isArray(assets) ? assets : []) {
      if (!String(asset.body || "").trim()) continue;
      sections.push((HEALTH_SECTIONS[section] || section) + ": " + asset.title + "\n" + asset.body);
    }
  }
  return sections.join("\n\n").slice(0, 50000);
}

function latestSemanticReview(project) {
  return Array.isArray(project.continuityReviews) && project.continuityReviews.length
    ? project.continuityReviews[0]
    : null;
}

function renderSemanticReview(project) {
  const report = document.getElementById("semanticReviewReport");
  const latest = latestSemanticReview(project);
  if (!latest) {
    report.hidden = true;
    report.textContent = "";
    return;
  }
  report.hidden = false;
  report.textContent = "Reviewed " + new Date(latest.createdAt).toLocaleString() + "\n\n" + latest.report;
}

async function runSemanticReview() {
  const project = getActiveProject();
  const button = document.getElementById("runSemanticReviewBtn");
  if (!project) return;
  if (!window.puter || !window.puter.ai || typeof window.puter.ai.chat !== "function") {
    healthStatus("Puter is unavailable. Open the live HTTPS site to run the deep review.", "error");
    return;
  }
  button.disabled = true;
  button.textContent = "Reviewing canon...";
  healthStatus("Reviewer is checking story logic...");
  const prompt = [
    "Review this story project for semantic continuity problems.",
    "Check character motivations, relationships, world rules, timelines, episode causality, fight logic, and whether storyboard plans match the written story.",
    "Separate definite contradictions from optional improvements. Reference exact asset names. Do not invent missing facts.",
    "Return sections: Overall assessment, Definite contradictions, Risky or unclear continuity, What is consistent, and Prioritized fixes.",
    buildSemanticReviewSnapshot(project)
  ].join("\n\n");
  try {
    const result = await window.puter.ai.chat([
      { role: "system", content: "You are a careful continuity editor for a story-planning application." },
      { role: "user", content: prompt }
    ], { model: "google/gemini-2.5-flash" });
    const report = typeof result === "string" ? result : result && result.message && result.message.content;
    if (!report) throw new Error("Reviewer returned no report.");
    if (!Array.isArray(project.continuityReviews)) project.continuityReviews = [];
    project.continuityReviews.unshift({ id: "review-" + Date.now().toString(36), createdAt: new Date().toISOString(), report });
    project.continuityReviews = project.continuityReviews.slice(0, 5);
    const saved = saveState();
    renderSemanticReview(project);
    healthStatus(saved ? "Deep continuity review saved." : "Review generated, but browser storage is full.", saved ? undefined : "error");
  } catch (error) {
    console.error("Deep continuity review failed.", error);
    healthStatus("Deep review failed. Check Puter availability and try again.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "✦ Run deep continuity review";
  }
}

function bootHealth() {
  loadState();
  const project = getActiveProject();
  const locked = document.getElementById("healthLocked");
  const workspace = document.getElementById("healthWorkspace");
  if (!hasHealthData(project)) {
    locked.hidden = false;
    workspace.hidden = true;
    return;
  }
  locked.hidden = true;
  workspace.hidden = false;
  document.getElementById("healthProjectStatus").textContent = project.title;
  renderDependencyGraph(project);
  renderHealth(project);
  renderSemanticReview(project);
  document.getElementById("runSemanticReviewBtn").addEventListener("click", runSemanticReview);
  healthStatus("Checked " + new Date().toLocaleTimeString());
}

bootHealth();
