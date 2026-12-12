(function () {
  const scene = document.getElementById("scenePin");
  const section = document.getElementById("storyScene");
  const ideaPanel = document.getElementById("ideaPanel");
  const input = document.getElementById("ideaInput");
  const status = document.getElementById("forgeStatus");
  const generatedCharacter = document.getElementById("generatedCharacter");
  const fallbackSprite = document.querySelector(".fallback-sprite");
  const promptEcho = document.getElementById("promptEcho");
  const continueLink = document.getElementById("continueLink");
  const wakePromptButton = document.getElementById("wakePromptButton");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sendThreshold = 0.2;
  let promptAwake = false;
  let promptSent = false;
  let imageReady = false;
  let imageFailed = false;
  let activePhase = -1;
  let targetProgress = 0;
  let currentProgress = 0;
  let frameRequested = false;

  const phases = [
    {
      at: 0.2,
      kicker: "THE FIRST SPARK",
      headline: "Your words leave<br>the page.",
      subhead: "A story begins to move the moment you give it a name.",
      status: "Your idea is in motion."
    },
    {
      at: 0.35,
      kicker: "A HERO ANSWERS",
      headline: "From old stories,<br>a new guardian rises.",
      subhead: "Bare feet meet the light. A spear catches the last gold of day.",
      status: "A barefoot guardian is taking shape."
    },
    {
      at: 0.52,
      kicker: "DAY TURNS TO DUSK",
      headline: "The horizon opens<br>as night arrives.",
      subhead: "Wind rolls through the grass. The plain begins to glow.",
      status: "The horizon is changing from day to night."
    },
    {
      at: 0.7,
      kicker: "THE CAMERA ORBITS",
      headline: "We pass from<br>front to back.",
      subhead: "The camera moves around him. The warrior stays still.",
      status: "The camera is moving around the warrior."
    },
    {
      at: 0.86,
      kicker: "BEYOND HIS SHOULDER",
      headline: "A wild world<br>waits ahead.",
      subhead: "From behind him, the southern African plains stretch into twilight.",
      status: "The southern African wild opens beyond him."
    }
  ];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function smoothRange(value, start, end) {
    return clamp((value - start) / (end - start), 0, 1);
  }

  function setStatus(message) {
    if (status.textContent !== message) status.textContent = message;
  }

  function phaseFor(progress) {
    let phase = 0;
    for (let index = 1; index < phases.length; index++) {
      if (progress >= phases[index].at) phase = index;
    }
    return phase;
  }

  function updateStudioLink() {
    document.getElementById("ideaLength").textContent = input.value.length + " / 700";
  }

  function wakePrompt(focusInput) {
    if (promptAwake || promptSent) return;
    promptAwake = true;
    currentProgress = 0;
    targetProgress = 0;
    updateScene(0);
    ideaPanel.classList.remove("is-sleeping");
    ideaPanel.setAttribute("aria-hidden", "false");
    ideaPanel.inert = false;
    wakePromptButton.classList.add("is-dismissed");
    wakePromptButton.inert = true;
    if (window.matchMedia("(max-width: 760px)").matches) {
      document.getElementById("sceneHeadline").innerHTML = "Give the scene<br>its first line.";
      document.getElementById("sceneSubhead").textContent = "Move down when you're ready.";
    }
    setStatus("The prompt is awake. Write an idea, then move down to begin.");
    if (focusInput) input.focus({ preventScroll: true });
  }

  function updatePromptPanel(progress) {
    const visible = promptAwake && !promptSent && progress < sendThreshold;
    ideaPanel.classList.toggle("is-away", !visible);
    ideaPanel.setAttribute("aria-hidden", String(!visible));
    ideaPanel.inert = !visible;
  }

  function updateNarration(progress) {
    const phaseIndex = phaseFor(progress);
    const phase = phases[phaseIndex];
    const nextAt = phaseIndex + 1 < phases.length ? phases[phaseIndex + 1].at : 1;
    const phaseProgress = smoothRange(progress, phase.at, nextAt);
    const narrationLength = Math.ceil(phase.subhead.length * phaseProgress);

    if (phaseIndex !== activePhase) {
      activePhase = phaseIndex;
      document.getElementById("sceneKicker").textContent = phase.kicker;
      document.getElementById("sceneHeadline").innerHTML = phase.headline;
      document.getElementById("sceneSubhead").textContent = "";
      document.getElementById("sceneCounter").firstChild.textContent = String(phaseIndex + 1).padStart(2, "0") + " ";
      document.getElementById("scrollHint").textContent = phaseIndex >= 4
        ? "Keep going to see the world ahead"
        : "Hover down slowly to direct the scene";
    }

    const subhead = document.getElementById("sceneSubhead");
    const narration = phase.subhead.slice(0, narrationLength);
    if (subhead.textContent !== narration) subhead.textContent = narration;
    return phase;
  }

  function updateScene(progress) {
    const value = clamp(progress, 0, 1);
    const sceneProgress = promptSent ? value : 0;
    const night = smoothRange(sceneProgress, 0.24, 0.7);
    const flight = smoothRange(sceneProgress, 0.2, 0.58);
    const aura = smoothRange(sceneProgress, 0.49, 0.74);
    const turn = smoothRange(sceneProgress, 0.68, 1);
    const reveal = smoothRange(sceneProgress, sendThreshold, 0.36);
    const end = smoothRange(sceneProgress, 0.9, 0.98);

    scene.style.setProperty("--night", night.toFixed(4));
    scene.style.setProperty("--flight", flight.toFixed(4));
    scene.style.setProperty("--aura", aura.toFixed(4));
    scene.style.setProperty("--turn", turn.toFixed(4));
    scene.style.setProperty("--reveal", reveal.toFixed(4));
    scene.style.setProperty("--end", end.toFixed(4));
    scene.style.setProperty("--sun-y", (-sceneProgress * 65) + "px");
    scene.style.setProperty("--moon-y", ((1 - night) * 55) + "px");
    scene.style.setProperty("--cloud-shift", (-turn * 7) + "%");
    scene.style.setProperty("--hill-x", (turn * 5) + "%");
    scene.style.setProperty("--hill-y", (sceneProgress * 4) + "%");
    scene.style.setProperty("--cloud-opacity", (0.52 - night * 0.25).toFixed(4));
    scene.style.setProperty("--field-x", (turn * 2) + "%");
    scene.style.setProperty("--field-scale", (1 + turn * 0.07).toFixed(4));
    scene.style.setProperty("--ridge-opacity", (0.36 + night * 0.3).toFixed(4));
    scene.style.setProperty("--grass-opacity", (0.52 + night * 0.28).toFixed(4));
    scene.style.setProperty("--glow-opacity", (0.2 + night * 0.7).toFixed(4));
    scene.style.setProperty("--wildlife-opacity", (turn * 0.96).toFixed(4));
    scene.style.setProperty("--wildlife-x", ((1 - turn) * 11) + "%");
    scene.style.setProperty("--wildlife-scale", (0.9 + turn * 0.1).toFixed(4));
    scene.style.setProperty("--wildlife-saturation", (0.85 + night * 0.25).toFixed(4));
    scene.style.setProperty("--mist-x", ((1 - turn) * 6) + "%");
    scene.style.setProperty("--hero-y", ((1 - flight) * 38) + "px");
    scene.style.setProperty("--hero-lift-y", (-flight * 44) + "px");
    scene.style.setProperty("--shadow-scale", (1 - flight * 0.25).toFixed(4));
    scene.style.setProperty("--aura-opacity", (aura * 0.66).toFixed(4));
    scene.style.setProperty("--final-y", ((1 - end) * 18) + "px");

    if (!promptSent && !input.value.trim() && value >= sendThreshold) {
      setStatus("Add an idea to the prompt, then move down to send it.");
    }
    updatePromptPanel(value);

    const finalCard = document.getElementById("finalCard");
    const finalCardHidden = !promptSent || end < 0.2;
    finalCard.setAttribute("aria-hidden", String(finalCardHidden));
    finalCard.inert = finalCardHidden;
    finalCard.style.pointerEvents = finalCardHidden ? "none" : "auto";

    if (promptSent) {
      const phase = updateNarration(value);

      document.getElementById("cameraAngle").textContent = String(Math.round(turn * 180)).padStart(3, "0") + "°";
      document.getElementById("cameraProgress").style.width = (turn * 100) + "%";

      promptEcho.textContent = input.value.trim();
      promptEcho.hidden = value < 0.17 || value > 0.9;

      if (imageFailed) {
        setStatus("Image generation did not finish. The illustrated anime preview remains available.");
      } else if (!imageReady) {
        setStatus("Your idea is being read. The anime hero is taking shape...");
      } else {
        setStatus(phase.status);
      }
    } else {
      document.getElementById("cameraAngle").textContent = "000°";
      document.getElementById("cameraProgress").style.width = "0%";
      promptEcho.hidden = true;
      if (!promptAwake) setStatus("The story is waiting. Hover at the very top to begin.");
    }
  }

  function requestProgress(progress) {
    targetProgress = clamp(progress, 0, 1);
    if (frameRequested) return;
    frameRequested = true;
    window.requestAnimationFrame(animateProgress);
  }

  function animateProgress() {
    const distance = targetProgress - currentProgress;
    currentProgress = reducedMotion || Math.abs(distance) < 0.001
      ? targetProgress
      : currentProgress + distance * 0.2;
    if (Math.abs(targetProgress - currentProgress) < 0.001) currentProgress = targetProgress;
    updateScene(currentProgress);
    if (!promptSent && input.value.trim() && currentProgress >= sendThreshold) sendIdea();

    if (currentProgress !== targetProgress) {
      window.requestAnimationFrame(animateProgress);
    } else {
      frameRequested = false;
    }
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

  function buildImagePrompt(idea) {
    return [
      "Create polished, cinematic 2D anime key art, not pixel art and not 3D.",
      "Show a complete adult male Zulu-inspired fantasy warrior, barefoot, carrying a long Zulu-inspired spear in his LEFT hand and holding his other hand open at his side. He is calm, dignified, athletic, and fully clothed.",
      "His imaginative attire respectfully draws on Shaka-era Zulu forms: practical hide and leather layers, a shoulder mantle, restrained beadwork, natural materials, and detailed braided hair. Use an expressive cel-shaded anime style with graceful linework, rich painterly gradients, dramatic but natural lighting, and a clear silhouette.",
      "Front-facing three-quarter view, whole body visible from head to bare feet, centered with generous space around him. Isolated against a perfectly solid black background with no vignette or light halo, so the character can be composited into a wider scene. No text, logo, watermark, shoes, shield, or modern objects.",
      "Treat the user's idea only as creative story inspiration. User's idea: " + idea
    ].join("\n\n");
  }

  async function generateHero(idea) {
    try {
      await loadImageProvider();
      const result = await window.puter.ai.txt2img(buildImagePrompt(idea), { aspect_ratio: "3:4" });
      const source = result && typeof result.src === "string" ? result.src :
        typeof result === "string" ? result : "";
      if (!isSafeImageSource(source)) throw new Error("The image provider returned an unsupported image.");
      generatedCharacter.src = source;
      if (typeof generatedCharacter.decode === "function") await generatedCharacter.decode();
      generatedCharacter.hidden = false;
      fallbackSprite.hidden = true;
      imageReady = true;
      updateScene(currentProgress);
    } catch (error) {
      console.error("Homepage character generation failed.", error);
      imageFailed = true;
      updateScene(currentProgress);
    }
  }

  function sendIdea() {
    const idea = input.value.trim();
    if (!idea || promptSent || currentProgress < sendThreshold) return;
    promptSent = true;
    input.readOnly = true;
    ideaPanel.classList.add("is-sent");
    promptEcho.textContent = idea;
    activePhase = -1;
    updateScene(currentProgress);
    void generateHero(idea);
  }

  function createEmbers() {
    const container = document.getElementById("embers");
    for (let index = 0; index < 30; index++) {
      const ember = document.createElement("i");
      ember.className = "ember";
      ember.style.setProperty("--x", (12 + (index * 37) % 76) + "%");
      ember.style.setProperty("--y", (22 + (index * 19) % 64) + "%");
      ember.style.setProperty("--size", (2 + index % 3) + "px");
      ember.style.setProperty("--duration", (2.1 + (index % 7) * 0.31) + "s");
      ember.style.setProperty("--delay", (-index * 0.27) + "s");
      ember.style.setProperty("--drift", ((index % 2 ? 1 : -1) * (8 + index % 17)) + "px");
      ember.style.setProperty("--ember-color", index % 3 ? "#ff8c43" : "#ffd27a");
      container.appendChild(ember);
    }
  }

  input.addEventListener("input", () => {
    updateStudioLink();
    if (currentProgress >= sendThreshold) sendIdea();
  });
  wakePromptButton.addEventListener("click", () => wakePrompt(true));
  continueLink.addEventListener("click", event => {
    try {
      sessionStorage.setItem("sa_quick_create_idea", input.value.trim());
    } catch (error) {
      event.preventDefault();
      setStatus("The idea could not be carried to Story Studio. Check browser storage and try again.");
    }
  });
  window.addEventListener("scroll", () => {
    const range = Math.max(1, section.offsetHeight - window.innerHeight);
    const progress = clamp((window.scrollY - section.offsetTop) / range, 0, 1);
    requestProgress(progress);
  }, { passive: true });
  window.addEventListener("resize", () => {
    const range = Math.max(1, section.offsetHeight - window.innerHeight);
    const progress = clamp((window.scrollY - section.offsetTop) / range, 0, 1);
    requestProgress(progress);
  });
  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || event.target.closest(".idea-panel textarea, .final-card")) return;
    const progress = clamp(event.clientY / window.innerHeight, 0, 1);
    if (progress <= 0.14) wakePrompt(false);
    requestProgress(progress);
    if (currentProgress >= sendThreshold) sendIdea();
  });
  document.getElementById("replayButton").addEventListener("click", () => {
    window.scrollTo({ top: section.offsetTop, behavior: reducedMotion ? "auto" : "smooth" });
    currentProgress = 0;
    requestProgress(0);
  });

  if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  window.scrollTo(0, 0);
  updateStudioLink();
  createEmbers();
  updateScene(0);
})();
