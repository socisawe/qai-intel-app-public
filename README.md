# Intel — phone app

A small home-screen web app (PWA) for a personal research assistant.

- This repository holds **only the app's code**. It contains no data, briefs or keys.
- On first launch the app asks for a GitHub fine-grained token with access to one private repository. The token is stored only in the browser on that device and is sent only to `api.github.com`.
- Published automatically to GitHub Pages by `.github/workflows/pages.yml` on every push.

No build step: plain HTML, CSS and JavaScript. `vendor/` holds unmodified copies of [marked](https://github.com/markedjs/marked) and [DOMPurify](https://github.com/cure53/DOMPurify).
