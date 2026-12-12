(function () {
  const scene = document.getElementById("scenePin");
  const section = document.getElementById("storyScene");
  const form = document.getElementById("ideaForm");
  const input = document.getElementById("ideaInput");
  const sendButton = document.getElementById("sendIdeaButton");
  const status = document.getElementById("forgeStatus");
  const generatedCharacter = document.getElementById("generatedCharacter");
  const fallbackSprite = document.querySelector(".fallback-sprite");
  const promptEcho = document.getElementById("promptEcho");
  const continueLink = document.getElementById("continueLink");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let promptSent = false;
  let imageReady = false;
  let activePhase = -1;
  let scrollProgress = 0;
  let frameRequested = false;

  const phases = [
    { at: 0, kicker: "THE FIRST LINE", headline: "Every legend<br>starts somewhere.", subhead: "Give the horizon an idea. Then follow it into the dark.", status: "Your idea stays here until you send it.", counter: "01" },
    { at: 0.18, kicker: "THE IDEA IS HEARD", headline: "A thought crosses<br>the grassland.", subhead: "Your words become a shape against the far horizon.", status: "The idea has entered the forge.", counter: "02" },
    { at: 0.39, kicker: "A HERO TAKES SHAPE", headline: "The old world<br>stirs awake.", subhead: "A barefoot guardian rises from an imagined southern African plain.", status: "The character is taking form.", counter: "03" },
    { at: 0.58, kicker: "DUSK BECOMES FIRE", headline: "Night gathers.<br>His spirit burns.", subhead: "A living ember traces the outline of his next journey.", status: "The fiery aura is waking.", counter: "04" },
    { at: 0.8, kicker: "THE CAMERA TURNS", headline: "A new view<br>of the legend.", subhead: "From first encounter to the path that waits behind him.", status: "Turning toward the story ahead.", counter: "05" }
  ];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function smoothRange(value, start, end) {
    return clamp((value - start) / (end - start), 0, 1);
  }

  function updateStudioLink() {
    continueLink.href = "studio.html?mode=quick";
    document.getElementById("ideaLength").textContent = input.value.length + " / 700";
  }

  function updateScene(progress) {
    const value = clamp(progress, 0, 1);
    const night = smoothRange(value, 0.27, 0.67);
    const flight = smoothRange(value, 0.15, 0.58);
    const aura = smoothRange(value, 0.44, 0.69);
    const turn = smoothRange(value, 0.68, 1);
    const reveal = smoothRange(value, 0.19, 0.37);
    const end = smoothRange(value, 0.88, 0.97);

    scene.style.setProperty("--progress", value.toFixed(4));
    scene.style.setProperty("--night", night.toFixed(4));
    scene.style.setProperty("--flight", flight.toFixed(4));
    scene.style.setProperty("--aura", aura.toFixed(4));
    scene.style.setProperty("--turn", turn.toFixed(4));
    scene.style.setProperty("--reveal", reveal.toFixed(4));
    scene.style.setProperty("--end", end.toFixed(4));
    document.getElementById("cameraAngle").textContent = String(Math.round(turn * 180)).padStart(3, "0") + "°";
    document.getElementById("cameraProgress").style.width = (turn * 100) + "%";
    document.getElementById("sceneCounter").firstChild.textContent = phases[phaseFor(value)].counter + " ";
    const finalCard = document.getElementById("finalCard");
    finalCard.setAttribute("aria-hidden", String(end < 0.05));
    finalCard.style.pointerEvents = end > 0.05 ? "auto" : "none";
    form.setAttribute("aria-hidden", String(value >= 0.18));
    form.inert = value >= 0.18;
    form.style.pointerEvents = value < 0.18 ? "auto" : "none";
    promptEcho.textContent = input.value.trim();
    promptEcho.hidden = !promptSent || value < 0.17 || value > 0.88;

    const phase = phaseFor(value);
    if (phase !== activePhase) {
      activePhase = phase;
      const current = phases[phase];
      document.getElementById("sceneKicker").textContent = current.kicker;
      document.getElementById("sceneHeadline").innerHTML = current.headline;
      document.getElementById("sceneSubhead").textContent = current.subhead;
      status.textContent = !promptSent && phase > 0 ? "Send an idea above to give this scene its own hero." : current.status;
      document.getElementById("scrollHint").textContent = value > 0.72
        ? "Keep going to see the path behind him"
        : "Move your cursor down or scroll to direct the scene";
    }

    if (value > 0.18 && !promptSent) {
      status.textContent = "Send an idea above to give this scene its own hero.";
    } else if (promptSent && !imageReady) {
      status.textContent = "The forge is still shaping your pixel-art character.";
    } else if (promptSent && imageReady && phase >= 2 && phase < 4) {
      status.textContent = phases[phase].status;
    }
  }

  function phaseFor(progress) {
    let phase = 0;
    for (let index = 1; index < phases.length; index++) {
      if (progress >= phases[index].at) phase = index;
    }
    return phase;
  }

  function updateFromScroll() {
    const range = Math.max(1, section.offsetHeight - window.innerHeight);
    scrollProgress = clamp((window.scrollY - section.offsetTop) / range, 0, 1);
    updateScene(scrollProgress);
  }

  function requestScrollUpdate() {
    if (frameRequested) return;
    frameRequested = true;
    window.requestAnimationFrame(() => {
      frameRequested = false;
      updateFromScroll();
    });
  }

  function isSafeImageSource(source) {
    return typeof source === "string" &&
      (/^https?:\/\//i.test(source) || /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source));
  }

  function loadImageProvider() {
    if (window.puter && window.puter.ai && typeof window.puter.ai.txt2img === "function") {
      return Promise.resolve();
    }
    const isLocalServer = window.location.protocol === "http:" &&
      (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
    if (window.location.protocol !== "https:" && !isLocalServer) {
      return Promise.reject(new Error("Open the live HTTPS site to use image generation."));
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.puter.com/v2/";
      script.async = true;
      script.onload = () => {
        if (window.puter && window.puter.ai && typeof window.puter.ai.txt2img === "function") resolve();
        else reject(new Error("The image provider loaded without its generation service."));
      };
      script.onerror = () => reject(new Error("The image provider could not be loaded."));
      document.head.appendChild(script);
    });
  }

  function pixelateImage(source) {
    return new Promise(resolve => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 96;
          canvas.height = 128;
          const context = canvas.getContext("2d");
          if (!context) {
            resolve(source);
            return;
          }
          context.imageSmoothingEnabled = false;
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/png"));
        } catch (error) {
          resolve(source);
        }
      };
      image.onerror = () => resolve(source);
      image.src = source;
    });
  }

  function buildImagePrompt(idea) {
    return [
      "Create a full-body, front-facing hero character sprite in finely detailed 16-bit pixel art.",
      "A dignified adult Zulu-inspired fantasy guardian, barefoot with both feet clearly visible, carrying a Zulu-inspired spear with a long dark-wood shaft and leaf-shaped metal tip in his LEFT hand. His other hand is relaxed and open at his side.",
      "Clothing draws respectfully on Shaka-era Zulu forms: a practical hide-and-leather waist wrap, a small shoulder mantle, restrained beadwork and natural materials. Historically inspired fantasy, not a costume caricature. No shoes, no modern objects, no shield, no text, no watermark.",
      "Strong readable pixel silhouette, carefully grouped pixels, warm dark skin tones, cinematic rim light. Center the complete character on a plain deep midnight background for easy visual compositing.",
      "The backdrop of the wider scene is a sun-baked ochre grassland inspired by southern African highveld, not literal Sahara dunes.",
      "Use the user's idea only as creative story inspiration; keep the character recognizable and fully in frame.",
      "User's story idea: " + idea
    ].join("\n\n");
  }

  async function sendIdea(event) {
    event.preventDefault();
    const idea = input.value.trim();
    if (!idea) {
      status.textContent = "Write a story idea first, then send it to the forge.";
      input.focus();
      return;
    }
    if (promptSent) return;
    promptSent = true;
    sendButton.disabled = true;
    sendButton.querySelector("span").textContent = "The forge is listening...";
    input.readOnly = true;
    promptEcho.textContent = idea;
    updateStudioLink();
    status.textContent = "Your prompt is being read. The character is taking shape...";
    try {
      await loadImageProvider();
      const result = await window.puter.ai.txt2img(buildImagePrompt(idea), { aspect_ratio: "3:4" });
      const source = result && typeof result.src === "string" ? result.src :
        typeof result === "string" ? result : "";
      if (!isSafeImageSource(source)) throw new Error("The image provider returned an unsupported image.");
      generatedCharacter.src = await pixelateImage(source);
      generatedCharacter.hidden = false;
      fallbackSprite.hidden = true;
      imageReady = true;
      status.textContent = "Your pixel-art hero is ready. Move or scroll down to bring the scene to life.";
      sendButton.querySelector("span").textContent = "Hero created";
    } catch (error) {
      console.error("Homepage character generation failed.", error);
      status.textContent = error && error.message === "Open the live HTTPS site to use image generation."
        ? error.message
        : "The character could not be generated. The pixel-art preview is still here; try again in Story Studio.";
      sendButton.disabled = false;
      sendButton.querySelector("span").textContent = "Try image generation again";
      promptSent = false;
      input.readOnly = false;
    }
  }

  function createEmbers() {
    const container = document.getElementById("embers");
    for (let index = 0; index < 24; index++) {
      const ember = document.createElement("i");
      ember.className = "ember";
      ember.style.setProperty("--x", (12 + (index * 37) % 76) + "%");
      ember.style.setProperty("--y", (22 + (index * 19) % 64) + "%");
      ember.style.setProperty("--size", (2 + index % 3) + "px");
      ember.style.setProperty("--duration", (2.1 + (index % 7) * .31) + "s");
      ember.style.setProperty("--delay", (-index * .27) + "s");
      ember.style.setProperty("--drift", ((index % 2 ? 1 : -1) * (8 + index % 17)) + "px");
      ember.style.setProperty("--ember-color", index % 3 ? "#ff8c43" : "#ffd27a");
      container.appendChild(ember);
    }
  }

  input.addEventListener("input", updateStudioLink);
  continueLink.addEventListener("click", event => {
    try {
      sessionStorage.setItem("sa_quick_create_idea", input.value.trim());
    } catch (error) {
      event.preventDefault();
      status.textContent = "The idea could not be carried to Story Studio. Check browser storage and try again.";
    }
  });
  form.addEventListener("submit", sendIdea);
  window.addEventListener("scroll", requestScrollUpdate, { passive: true });
  window.addEventListener("resize", requestScrollUpdate);
  scene.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || event.target.closest(".idea-panel, .final-card")) return;
    const progress = clamp(event.clientY / window.innerHeight, 0, 1);
    updateScene(progress);
  });
  document.getElementById("replayButton").addEventListener("click", () => {
    window.scrollTo({ top: section.offsetTop, behavior: reducedMotion ? "auto" : "smooth" });
    updateScene(0);
  });
  createEmbers();
  updateStudioLink();
  updateFromScroll();
})();
