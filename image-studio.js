let imageStudioGenerating = false;

function setStatus(message, type) {
  const status = document.getElementById("imageStudioStatus");
  if (status) {
    status.textContent = message;
    status.classList.toggle("error", type === "error");
  }
}

function isSafeImageSource(source) {
  return typeof source === "string" &&
    (/^https?:\/\//i.test(source) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source));
}

function projectHasStoryData(project) {
  if (!project) return false;
  if (String(project.seedIdea || "").trim()) return true;
  return Object.values(project.assets || {}).some(assets =>
    Array.isArray(assets) && assets.some(asset => String(asset.body || "").trim()));
}

function getImageSourceEntries(project) {
  const entries = [];
  if (String(project.seedIdea || "").trim()) {
    entries.push({ id: "seed", title: "Project seed idea", body: project.seedIdea });
  }
  const labels = {
    storyBible: "Story Bible",
    world: "World",
    characters: "Character",
    episodes: "Episode",
    fights: "Fight",
    chatLogs: "Chat Log"
  };
  for (const [section, assets] of Object.entries(project.assets || {})) {
    if (section === "storyboards" || !Array.isArray(assets)) continue;
    for (const asset of assets) {
      if (String(asset.body || "").trim()) {
        entries.push({
          id: asset.id,
          title: (labels[section] || section) + ": " + asset.title,
          body: asset.body
        });
      }
    }
  }
  for (const storyboard of (project.assets.storyboards || [])) {
    let data;
    try {
      data = JSON.parse(storyboard.body);
    } catch (error) {
      continue;
    }
    if (!Array.isArray(data.panels)) continue;
    for (const [index, panel] of (data.panels || []).entries()) {
      if (!panel || !String(panel.imagePrompt || "").trim()) continue;
      entries.push({
        id: storyboard.id + "-panel-" + index,
        assetId: storyboard.id,
        title: storyboard.title + " · Panel " + (index + 1),
        body: panel.imagePrompt
      });
    }
  }
  return entries;
}

function getSelectedImageSource() {
  const project = getActiveProject();
  if (!project) return null;
  const selectedId = document.getElementById("imageSourceSelect").value;
  return getImageSourceEntries(project).find(entry => entry.id === selectedId) || null;
}

function buildDefaultImagePrompt(source) {
  if (!source) return "Create a clean, colorful anime-style story illustration with a clear silhouette and expressive lighting.";
  const storyText = String(source.body || "").replace(/\s+/g, " ").trim().slice(0, 1200);
  return [
    "Create a clean, colorful anime-inspired illustration for a story project.",
    "Use readable silhouettes, expressive faces, cinematic composition, and a cohesive palette.",
    "Do not add written words, captions, logos, or watermarks.",
    "Story material:",
    source.title + " — " + storyText
  ].join("\n\n");
}

function renderSourceOptions() {
  const project = getActiveProject();
  const select = document.getElementById("imageSourceSelect");
  const current = select.value;
  const requestedSource = new URLSearchParams(window.location.search).get("source");
  select.replaceChildren();
  for (const entry of getImageSourceEntries(project)) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.title;
    select.appendChild(option);
  }
  const entries = getImageSourceEntries(project);
  if (entries.some(entry => entry.id === requestedSource)) select.value = requestedSource;
  else if (entries.some(entry => entry.id === current)) select.value = current;
  if (!select.value && select.options.length) select.selectedIndex = 0;
  const source = getSelectedImageSource();
  const prompt = document.getElementById("imagePromptInput");
  if (source && !prompt.value.trim()) prompt.value = buildDefaultImagePrompt(source);
}

function getGalleryImages(project) {
  const images = Array.isArray(project.images) ? project.images.map(image => ({ ...image })) : [];
  for (const storyboard of project.assets.storyboards || []) {
    let data;
    try {
      data = JSON.parse(storyboard.body);
    } catch (error) {
      continue;
    }
    for (const [index, panel] of (data.panels || []).entries()) {
      if (isSafeImageSource(panel.imageSrc)) {
        images.push({
          id: storyboard.id + "-panel-" + index,
          title: storyboard.title + " · Panel " + (index + 1),
          prompt: panel.imagePrompt,
          src: panel.imageSrc
        });
      }
    }
  }
  return images;
}

function renderGallery() {
  const project = getActiveProject();
  const gallery = document.getElementById("imageGallery");
  gallery.replaceChildren();
  const images = getGalleryImages(project);
  if (!images.length) {
    const empty = document.createElement("p");
    empty.className = "image-gallery-empty";
    empty.textContent = "No generated images yet. Use the prompt above to create the first one.";
    gallery.appendChild(empty);
    return;
  }
  for (const imageData of images) {
    const card = document.createElement("article");
    card.className = "image-card";
    const image = document.createElement("img");
    image.src = imageData.src;
    image.alt = imageData.title || "Generated story image";
    image.loading = "lazy";
    const title = document.createElement("h3");
    title.textContent = imageData.title || "Generated story image";
    const prompt = document.createElement("p");
    prompt.textContent = imageData.prompt || "Generated from project material.";
    card.append(image, title, prompt);
    if (isSafeImageSource(imageData.src)) {
      const download = document.createElement("a");
      download.className = "image-download";
      download.href = imageData.src;
      download.download = (imageData.title || "story-image").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".png";
      download.textContent = "Download image";
      card.appendChild(download);
    }
    gallery.appendChild(card);
  }
}

async function generateImage() {
  if (imageStudioGenerating) return;
  const project = getActiveProject();
  const prompt = document.getElementById("imagePromptInput").value.trim();
  if (!project || !projectHasStoryData(project)) {
    setStatus("Add story data before generating an image.", "error");
    return;
  }
  if (!prompt) {
    setStatus("Add an image prompt first.", "error");
    document.getElementById("imagePromptInput").focus();
    return;
  }
  if (!window.puter || !window.puter.ai || typeof window.puter.ai.txt2img !== "function") {
    setStatus("Puter image generation is unavailable. Open this page from the live HTTPS site and try again.", "error");
    return;
  }
  imageStudioGenerating = true;
  const button = document.getElementById("generateImageBtn");
  button.disabled = true;
  button.textContent = "Generating image...";
  setStatus("Puter is generating your story image...");
  try {
    const result = await window.puter.ai.txt2img(prompt, { aspect_ratio: "3:4" });
    const source = result && typeof result.src === "string" ? result.src : typeof result === "string" ? result : "";
    if (!isSafeImageSource(source)) throw new Error("Puter returned an unsupported image.");
    const sourceEntry = getSelectedImageSource();
    if (!Array.isArray(project.images)) project.images = [];
    project.images.push({
      id: uid("image"),
      title: sourceEntry ? sourceEntry.title + " image" : "Story image",
      prompt,
      sourceAssetId: sourceEntry && sourceEntry.id !== "seed" ? sourceEntry.assetId || sourceEntry.id : null,
      src: source,
      createdAt: new Date().toISOString()
    });
    const saved = saveState();
    renderGallery();
    setStatus(saved ? "Image generated and saved to this project." : "Image generated, but browser storage is full. Export a backup.", saved ? undefined : "error");
  } catch (error) {
    console.error("Image Studio generation failed.", error);
    setStatus("Image generation failed. Check Puter availability and try again.", "error");
  } finally {
    imageStudioGenerating = false;
    button.disabled = false;
    button.textContent = "✦ Generate anime image";
  }
}

function bootImageStudio() {
  loadState();
  const project = getActiveProject();
  const locked = document.getElementById("imageStudioLocked");
  const workspace = document.getElementById("imageStudioWorkspace");
  if (!projectHasStoryData(project)) {
    locked.hidden = false;
    workspace.hidden = true;
    return;
  }
  locked.hidden = true;
  workspace.hidden = false;
  document.getElementById("imageProjectStatus").textContent = project.title;
  renderSourceOptions();
  renderGallery();
  document.getElementById("imageSourceSelect").addEventListener("change", () => {
    document.getElementById("imagePromptInput").value = buildDefaultImagePrompt(getSelectedImageSource());
  });
  document.getElementById("generateImageBtn").addEventListener("click", generateImage);
}

bootImageStudio();
