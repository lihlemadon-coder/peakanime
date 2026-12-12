# Story Architect

The first visit opens a short **Current State** guide; use **Help / Focus** in the header to reopen it. The app includes Guided setup with collaborating story agents, the Story Bible and asset library, six specialist agents (Character Forge handles heroes and villains), configurable AI providers, project-wide review, relationship maps, project JSON backup/import, Markdown export, Clan / Faction generation, and six-panel comic storyboards with in-app Puter image generation. Agent replies are saved in a visible project chat history and routed into the matching section: Script Writer creates Episodes and storyboard plans, Fight Choreographer creates Fights, chat-log requests create Chat Logs, and World Smith / Character Forge update their sections. Selecting Reviewer opens a full text-and-image review preview, and the review-aware download includes the report.

## Phone layout plan

- On a phone, the workspace uses three bottom tabs: **Library**, **Write**, and **Agent**. Only the selected panel is shown, so the writing area stays readable instead of squeezing the desktop columns together.
- **Library** keeps project selection, project backup/import, the seed idea, and all six asset sections. Choose or add an asset to move to **Write**.
- **Write** keeps the title and editor, autosave, relationship map, Markdown download, character links, and chat-log preview. Its action buttons scroll horizontally when they do not fit.
- **Agent** keeps agent/provider selection, provider settings, chat, prompt copying, and adding a reply to the active asset.
- The desktop keeps its existing three-panel layout. The same project data, AI context, and localStorage persistence are used in both layouts.

## Run and try the app

1. Double-click `index.html` to open the app in a current browser. No install or build step is required.
2. Choose **Quick Create** to turn one idea into a world, cast, conflict, opening screenplay, and six-panel image plan in four AI writing requests. It stops before image generation and can open Image Studio with the first panel prompt selected. Choose **Beginner (Guided)** for the three-step story setup, or **Pro (Workspace)** for the full library and editor.
3. On a phone-sized screen, use **Library** to add/select an asset, **Write** to edit it, and **Agent** to draft a reply. Changes autosave in that browser.
4. To see the phone layout on a computer, narrow the browser window below 700 pixels or use the browser's device/mobile preview.
5. Once the project has an idea or another written asset, open **Image Studio** from the header (or continue directly from Quick Create) to generate and save anime-style visuals with Puter.
6. Open **Project Health** to inspect the read-only dependency graph and see missing or stale story components.

The app is static and has no backend. The repository's GitHub Actions workflow preserves ComicForge SA and publishes this app at `https://lihlemadon-coder.github.io/ComicForge-SA/vs/story-architect/`.

Each visitor's projects and provider keys stay in that visitor's browser; never publish an API key.

## Notes

- AI generation requires an internet connection and a configured provider. Provider keys are stored in browser localStorage, are not encrypted, and are sent directly to that provider.
- Export a project as JSON to make a portable backup. Import JSON restores it in the current browser.
- The app uses plain HTML, CSS, and JavaScript; no build or package installation is required.
