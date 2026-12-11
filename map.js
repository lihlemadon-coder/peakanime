const RELATIONSHIP_COLORS = {
  family: "#58c785",
  ally: "#5b8cff",
  enemy: "#f06464",
  mentor: "#ba83f5"
};

function parseRelationships() {
  const project = getActiveProject();
  if (!project) return { characters: [], relationships: [] };
  const characters = project.assets.characters;
  const byName = new Map(characters.map((character, index) => [
    character.title.trim().toLowerCase(),
    index
  ]));
  const relationships = [];
  characters.forEach((character, source) => {
    for (const rawLine of String(character.body || "").split(/\r?\n/)) {
      const line = rawLine.replace(/^[\s>*\-•]+/, "").replace(/\*\*/g, "");
      const match = line.match(/\bREL\s*:\s*(.+?)\s*\|\s*(family|ally|enemy|mentor)\b/i);
      if (!match) continue;
      const target = byName.get(match[1].trim().toLowerCase());
      if (target !== undefined) relationships.push({ source, target, type: match[2].toLowerCase() });
    }
  });
  return { characters, relationships };
}

function renderRelationshipMap(container) {
  const { characters, relationships } = parseRelationships();
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 800 300");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Character relationship map");

  const centerX = 400;
  const centerY = 130;
  const radius = Math.min(95, 28 * characters.length);
  const positions = characters.map((character, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index / Math.max(characters.length, 1));
    return {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle)
    };
  });

  for (const relationship of relationships) {
    const start = positions[relationship.source];
    const end = positions[relationship.target];
    const line = document.createElementNS(namespace, "line");
    line.setAttribute("x1", start.x);
    line.setAttribute("y1", start.y);
    line.setAttribute("x2", end.x);
    line.setAttribute("y2", end.y);
    line.setAttribute("stroke", RELATIONSHIP_COLORS[relationship.type]);
    line.style.stroke = RELATIONSHIP_COLORS[relationship.type];
    line.setAttribute("stroke-width", "4");
    line.setAttribute("class", "map-edge");
    line.setAttribute("aria-label", relationship.type);
    line.setAttribute("data-relationship", relationship.type);
    const title = document.createElementNS(namespace, "title");
    title.textContent = relationship.type + " relationship";
    line.appendChild(title);
    svg.appendChild(line);
  }

  characters.forEach((character, index) => {
    const position = positions[index];
    const circle = document.createElementNS(namespace, "circle");
    circle.setAttribute("cx", position.x);
    circle.setAttribute("cy", position.y);
    circle.setAttribute("r", "20");
    circle.setAttribute("class", "map-node");
    svg.appendChild(circle);
    const label = document.createElementNS(namespace, "text");
    label.setAttribute("x", position.x);
    label.setAttribute("y", position.y + 38);
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("class", "map-label");
    label.textContent = character.title;
    svg.appendChild(label);
  });

  let legendX = 18;
  for (const [type, color] of Object.entries(RELATIONSHIP_COLORS)) {
    const marker = document.createElementNS(namespace, "circle");
    marker.setAttribute("cx", legendX);
    marker.setAttribute("cy", "270");
    marker.setAttribute("r", "5");
    marker.setAttribute("fill", color);
    svg.appendChild(marker);
    const text = document.createElementNS(namespace, "text");
    text.setAttribute("x", legendX + 10);
    text.setAttribute("y", "275");
    text.setAttribute("class", "map-legend");
    text.textContent = type;
    svg.appendChild(text);
    legendX += 100;
  }
  container.replaceChildren(svg);
}
