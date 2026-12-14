# VSDA Deep Agent UI

## Color

- **Use the shared Aptiv palette on every screen in both themes.**
  Use the [Aptiv tokens](aptiv-brand-design/assets/design-tokens.json) through
  the [app theme](src/app/globals.css). Use `--aptiv-canvas` for the page,
  `--aptiv-surface` for panels and `--aptiv-action` for primary actions.
  This keeps the whole product vivid and recognizably Aptiv.
  <!-- 2026-12-12: "the entire project to looks vivid, attactive to users, and follows aptiv design style and color themes" -->

## Surfaces

- **Give new components the same rounded controls, soft surfaces and clear interaction states as the rest of the app.**
  Reuse the [shared controls](src/components/ui), `--aptiv-radius` for controls
  and `--aptiv-panel-radius` for panels. Make hover, keyboard focus, pressed
  and disabled states distinct so controls feel inviting and easy to use.
  <!-- 2026-12-12: "the colors and shapes of the current ui interface design style is not quite uer friendly" -->

## Interaction

- **Keep conversations readable and the message composer easy to reach.**
  Follow [ChatInterface](src/app/components/ChatInterface.tsx) and
  [ChatComposer](src/app/components/ChatComposer.tsx). Keep the message field
  and Send visible as space narrows, with secondary options in accessible menus.
  This keeps asking a question and following the answer familiar and intuitive.
  <!-- 2026-12-12: "learn the ui design of AI agents from claude code, chat gpt and other providers" -->
