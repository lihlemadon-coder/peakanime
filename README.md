# Peak Anime Worlds

The homepage is an anime-inspired, cursor-led story scene. Move the cursor to the top to wake the prompt, enter one idea, then move down to send it and begin the animation. Crossing that threshold sends one image-generation request; provider usage may apply. As the narration unfolds, the light changes from day to night, a Zulu-inspired warrior appears, and the camera orbits from his front to a southern African wildlife plain behind him. The warrior stays still as the view changes. If image generation is unavailable, the illustrated anime artwork remains as a local preview. Continue to **Quick Create** in `studio.html` to build a full story.

The separate Story Studio preserves the original writing app: Guided setup, Quick Create, the Story Bible and asset library, specialist agents, image generation, project review, relationship maps, and project backup/import.

## Phone layout plan

- On a phone, the workspace uses three bottom tabs: **Library**, **Write**, and **Agent**. Only the selected panel is shown, so the writing area stays readable instead of squeezing the desktop columns together.
- **Library** keeps project selection, project backup/import, the seed idea, and all six asset sections. Choose or add an asset to move to **Write**.
- **Write** keeps the title and editor, autosave, relationship map, Markdown download, character links, and chat-log preview. Its action buttons scroll horizontally when they do not fit.
- **Agent** keeps agent/provider selection, provider settings, chat, prompt copying, and adding a reply to the active asset.
- The desktop keeps its existing three-panel layout. The same project data, AI context, and localStorage persistence are used in both layouts.

## Run and try the app

1. Open `index.html` to experience the animated homepage. Use the top-hover prompt and move down after entering an idea. For Puter image generation, use the live HTTPS site rather than `file://`.
2. Choose **Open Story Studio** to reach the original app. Open `studio.html?mode=quick` to start directly in Quick Create.
3. Quick Create turns one idea into a world, cast, conflict, opening screenplay, and six-panel image plan in four AI writing requests. It stops before storyboard image generation and can open Image Studio with the first panel prompt selected. Guided and Pro workspaces remain available there.
4. On a phone-sized screen, use **Library**, **Write**, and **Agent** tabs in Story Studio. Changes autosave in that browser.
5. Once the project has story material, open **Image Studio** to generate visuals or **Project Health** to inspect the read-only dependency graph.

The app is static and has no backend. GitHub Pages publishes the homepage at `https://lihlemadon-coder.github.io/peakanime/`.

Each visitor's projects and provider keys stay in that visitor's browser; never publish an API key.

## Notes

- AI generation requires an internet connection and a configured provider. Provider keys are stored in browser localStorage, are not encrypted, and are sent directly to that provider.
- Export a project as JSON to make a portable backup. Import JSON restores it in the current browser.
- The app uses plain HTML, CSS, and JavaScript; no build or package installation is required.
