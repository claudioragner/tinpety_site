# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This is the static website for **Tinpety** ("a rede social do seu pet" — a social network for pets), an Android app. The site is served via GitHub Pages at **tinpety.com** (see `CNAME`) and exists primarily to host legal/policy pages required by app stores and to verify Android App Links.

There is no build system, package manager, linter, or test suite. The site is plain hand-written HTML — changes are made by editing the HTML files directly and pushing. To preview locally, open a file in a browser or serve the repo root (e.g. `python3 -m http.server`).

## Structure

- `index.html` — marketing home: sticky header with menu (CSS-only hamburger on mobile via `#menu-toggle` checkbox), hero, feature cards, Google Play CTA, footer linking the policy pages. Play Store links point to `https://play.google.com/store/apps/details?id=app.tinpety` (package from `assetlinks.json`). Uses the logo purple `#5c26ff` via CSS variables on `:root`.
- `logotipo.svg` — "Tinpety" wordmark (text only, purple `#5C26FF`), used as the logo in the shared header and footer. Copied from `design/logotipo_texto_roxo.svg` in the app repository (`claudioragner/tinpety_app`), which is where the brand assets live.
- `app-icon.png` — the Play Store icon (white horse with bow tie on purple, 512×512, square; the page rounds its corners with CSS), used as the home hero image and as the `og:image` share preview. Copied from `play-store-assets/icone_512x512.png` in the app repository.
- `favicon.png` — site favicon: purple horse with a white outline (so it stays visible on dark browser tabs), transparent background, 256×256. Rendered from `design/logo_cavalo_roxo_borda_branca.svg` in the app repository. Pages link it as `/favicon.png?v=2`; browsers cache favicons for a long time, so bump the `v` number in every page (including `404.html`) whenever the image changes.
- `privacidade/index.html` — Privacy Policy and Terms of Use (Política de Privacidade e Termos de Uso).
- `seguranca-infantil/index.html` — Child Safety Standards (Padrões de Segurança Infantil).
- `entrar/index.html` (login) and `cadastro/index.html` (sign-up) — account pages backed by the app's Firebase project (`yoshilove-4d5b8`): e-mail/password, Google, password reset, reactivation of deactivated accounts. A centered card on desktop that becomes the whole screen on phones (≤520px); prompts use native `<dialog>`. After a successful login `/entrar/` redirects to `?voltar=` (same-site paths only) or to `/perfil/`; when already signed in both pages show a "connected" panel. Both pages share the same inline CSS (mirror changes) and import `conta/conta.js`.
- `perfil/index.html` — "Meus pets", the signed-in user's profile, mirroring `PerfilFragment`/`PerfilViewModel` in the app: owner photo and name, "N Animais", accent-insensitive name search, sort cycling Aleatória → A–Z → Z–A (saved in `localStorage`; random is the app's default), and a grid of the user's pets (3 columns on phones, as in the app). Pets and profile update in real time (`onSnapshot`); pets without `imageUrl` are skipped and deceased ones (`dataFalecimento`) are shown in grayscale, as in the app. Photos honor the app's focus crop (`cropX`/`cropY`/`cropSize`, same math as `FocusCropTransformation`). Visitors without a session are sent to `/entrar/?voltar=/perfil/`. Its menu shows "Meus pets" in place of "Entrar". Read-only for now: pets are added and edited in the app.
- `conta/conta.js` — ES module with the shared auth logic: Firebase JS SDK from the gstatic CDN, the web app config (`firebaseConfig`, plus an optional App Check reCAPTCHA Enterprise key), validation, messages, the login throttle and sign-up limits, and the exact fields written to `usuarios/{uid}`. It mirrors `LoginActivity`, `CadastroUsuarioActivity`, `LoginThrottleHelper` and `CadastroGuardHelper` in the app repository; when a rule or a user field changes there, change it here too. While `firebaseConfig.apiKey`/`appId` are empty the pages show a "not enabled yet" notice and never call Firebase. The web config values are public by design (not secrets). Test locally against the Firebase Emulator (auth on 9099, Firestore on 8080, using the app's `firestore.rules`) by opening a page with `?emulador` on `localhost` (remembered for the tab in `sessionStorage`).
- `404.html` — not a plain error page: it is the fallback for App Links URLs like `tinpety.com/pet/{petId}`. Its inline script sends Android users to the app via an `intent://` URL (Play Store as fallback) and shows a download button otherwise. Keep its script working when editing it.
- `.well-known/assetlinks.json` — Android App Links verification for package `app.tinpety`. Contains the app's release SHA-256 certificate fingerprints; edit only when adding/rotating signing certificates, and keep it valid JSON.
- `.nojekyll` — disables Jekyll processing on GitHub Pages (required so `.well-known/` is served). Do not delete.
- `CNAME` — custom domain (`tinpety.com`). Do not delete or modify; GitHub Pages needs it.

## Conventions

- All user-facing content is in **Brazilian Portuguese** (`lang="pt-BR"`); keep new content in Portuguese.
- Each page is self-contained: inline `<style>` in the `<head>` and no external CSS. The only shared script is `conta/conta.js` (and the Firebase SDK it loads from gstatic), used by the account pages; the other pages load no external JS. When editing one policy page's styles, mirror the change in the other — `privacidade/` and `seguranca-infantil/` intentionally share the same look.
- `index.html`, `privacidade/`, `seguranca-infantil/`, `entrar/`, `cadastro/` and `perfil/` share the same header (logo, menu with "Entrar", "Baixar app" button, CSS-only mobile hamburger) and footer (Documentos, Contato, copyright). The markup and CSS are copied into each page, so a change to the menu or footer must be made in all six. On the inner pages the menu marks the current page with `aria-current="page"` and "Recursos" points to `/#recursos`.
- On the policy pages, the document styles are scoped under `main.doc` so they don't leak into the shared header and footer.
- Policy pages' visual identity: primary purple `#5c26ff` (the logo purple, same as the rest of the site), heading color `#1a1a2e`, body text `#212121`, `.highlight` boxes in `#f1ecff` (the home's light lavender) with `#3a12b8` text (a darker shade of the logo purple), Roboto/Arial font stack, centered max-width layout.
- Pages live in directories as `index.html` (e.g. `/privacidade/`) so URLs are clean, extension-less paths. Follow this pattern for new pages, and link them from `index.html`.
