# Art Forger

A multiplayer museum-heist party game that runs in a browser tab. Forgers sneak through a gallery, memorise a painting, paint a copy while blending into the crowd, swap it in and walk out with the original. A guard (a real player) tries to spot the fakes.

This is **Milestone 0**: a walkable museum and a test of whether two people can connect from where you are. The game itself comes next. The full plan and roadmap live in the project's Claude doc.

## Put it online (GitHub Pages)

1. In this repo: **Settings → Pages**.
2. Source: **Deploy from a branch**. Branch: **main**. Folder: **/docs**. Save.
3. After a minute the game is at `https://<your-username>.github.io/illegalforgery/`.

The built game is already in `docs/`, so there is nothing to install.

## The Milestone 0 test (do this on the school Chromebook)

1. Open the address above.
2. Read the **Network check** card. Green is good. Yellow or red tells us what the school network is blocking.
3. Press **Copy results** and paste them back to Claude.
4. Press **Make a room** on one device (or one tab). It gives a 4-letter code.
5. On a second device or tab, type the code and press **Join**. Both of you should see each other walking around.

Controls: click the scene, then W A S D to walk, Shift to run, mouse to look, Esc brings the menu back. Phones have no touch controls yet.

Frame rate: 60 fps is the minimum. If a machine can't hold it, the picture quietly gets less sharp instead of choppy.

## Testing options

- `?broker=host:port` (add `&secure=1` for https) uses your own matchmaking server instead of the free public one.
- `?scale=0.6` fixes the render sharpness and turns the automatic adjustment off.

## Working on it

```
npm install
npm run dev      # local preview
npm run build    # writes the game into docs/
```

Commit the rebuilt `docs/` folder so GitHub Pages picks up changes.
