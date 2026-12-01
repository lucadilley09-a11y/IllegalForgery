# Browser tech for a PEAK-style 3D co-op climbing game in three.js

Research limits: rapier.rs and threejs.org were NOT fetchable in this session (host not in network allowlist), so those docs are cited only via search-result snippets. Several areas (climbing design, terrain, stylized rendering, audio, input) were not researched with sources; they are listed under Gaps rather than filled from memory.

## Physics: Rapier vs alternatives

### Takeaway
Rapier (`@dimforge/rapier3d-compat`) is the pragmatic default: WASM embedded in JS so Vite needs no config, has a built-in character controller, joints (incl. rope/spring), and snapshot APIs. Jolt WASM is much larger on disk; its in-browser size and performance were not verified.

### Cited Findings
- Registry-verified current versions (queried 2026-12-01): `three` 0.187.0 (matches the repo's ^0.187) — [npm registry](https://registry.npmjs.org/three/latest); `@dimforge/rapier3d-compat` 0.21.0, unpackedSize ~15.0 MB (unpacked package size, not the shipped wasm/JS bytes) — [npm registry](https://registry.npmjs.org/@dimforge/rapier3d-compat/latest); `jolt-physics` 1.1.2, unpackedSize ~46.8 MB (all flavours combined; not the browser download) — [npm registry](https://registry.npmjs.org/jolt-physics/latest); `peerjs` 1.5.5 — [npm registry](https://registry.npmjs.org/peerjs/latest).
- Search snippets showed conflicting Rapier versions (0.19.1, 0.17.3, 0.14.0); these were stale caches. The registry value 0.21.0 supersedes them — [Socket](https://socket.dev/npm/package/@dimforge/rapier3d-compat/overview/0.19.1), [npm](https://npmjs.com/package/%40dimforge%2Frapier3d-compat).
- Rapier JS docs (via search snippet): the JS/WASM build is cross-platform deterministic only if inputs are too; Math.sin/cos etc. are not cross-platform deterministic, so feed physics inputs from deterministic ops. `world.takeSnapshot()` returns a Uint8Array; `World.restoreSnapshot(snapshot)` restores it — [Rapier determinism](https://rapier.rs/docs/user_guides/javascript/determinism), [serialization](https://rapier.rs/docs/user_guides/javascript/serialization).
- Cross-platform determinism requires the separate `@dimforge/rapier3d-deterministic` build (slower than standard/SIMD builds); standard builds are only locally deterministic on the same machine — [Rapier determinism](https://rapier.rs/docs/user_guides/javascript/determinism).
- Open GitHub issue #910 reports non-deterministic BroadPhase behavior after restoring a serialized snapshot in a rollback-netcode setting; resolution unknown — [dimforge/rapier#910](https://github.com/dimforge/rapier/issues/910). Treat snapshot rollback as risky until tested.
- Ragdoll in Rapier: dynamic body per part + joints; spherical joints for shoulders/hips/neck; put parts in a non-self-colliding collision group; set body positions first, then compute joint anchors; sync meshes to bodies every frame — [MasterAllArts lesson](https://masterallarts.pages.dev/learn/threejs-from-zero/s2-03-joints-ragdoll/), [dev.to ragdoll write-up](https://dev.to/mattvb91/realistic-ragdoll-physics-in-threejs-1pko).
- Rope: `RAPIER.JointData.rope(...)` exists as a distance-limited joint; one forum thread reports chained BallJoint/FixedJoint ropes behaved poorly in r3f-rapier with no accepted fix — [MasterAllArts](https://masterallarts.pages.dev/learn/threejs-from-zero/s2-03-joints-ragdoll/), [three.js forum](https://discourse.threejs.org/t/need-help-with-rope-feature-in-react-three-fiber-rapier/87382).
- Rapier has an official kinematic character controller guide — [Rapier character controller](https://rapier.rs/docs/user_guides/templates/character_controller/).
- three.js ships a Jolt addon doc page, and the example imports Jolt from a CDN at runtime (not bundled) — [three.js JoltPhysics docs](https://threejs.org/docs/pages/JoltPhysics.html). `jolt-physics` ships 7 flavours (wasm-compat embeds wasm in JS; wasm ships separate file; multithread variants) — [npm jolt-physics](https://npmjs.com/package/jolt-physics).

### Inferences
- For 4-player co-op, host-authoritative with state snapshots (not lockstep/rollback) avoids needing cross-platform determinism and the #910 risk; only clients' visuals interpolate.
- Using the KCC for root/hips plus joint-attached limbs is plausible but no source demonstrates it; prototype early.
- Jolt's multithreaded flavours need SharedArrayBuffer (COOP/COEP headers), which GitHub Pages cannot set; stick to single-thread builds (inference from general platform knowledge, not sourced here).

### Gaps
- No sourced comparison of cannon-es or Havok (HavokPhysics npm, licensing/size) — not searched.
- No measured performance/bundle (gzipped wasm) numbers for Rapier vs Jolt; bundlephobia not reachable.
- Rapier's compat wasm download size and SIMD build availability on Safari unverified.
- No verified Rapier-based rope-bridge/climbing example.

## Climbing implementation (grab, IK, active ragdoll, game feel)

### Takeaway
Not researched with sources beyond Rapier joint/ragdoll material above.

### Cited Findings
- See ragdoll/joint findings above (spherical joints, collision groups). 

### Inferences
- Rapier ray/shape casts (`world.castRay`, `castShape`) are the natural primitives for hand-grab detection; not verified in this session.

### Gaps
- No sourced material on BotW/Jusant/Human Fall Flat/Gang Beasts climbing, two-bone IK in three.js (e.g. CCDIKSolver in three/addons), coyote/grab buffering, or stamina feel. Needs a follow-up pass.

## Terrain and level generation

### Takeaway
Not researched with sources.

### Cited Findings
- None.

### Inferences
- Rapier supports trimesh colliders built from vertex/index arrays, which fits worker-generated meshes (general knowledge, unverified here).

### Gaps
- Marching cubes/SDF, seeded generation, worker generation, trimesh cost and chunk streaming all unresearched.

## Rendering performance

### Takeaway
InstancedMesh/BatchedMesh cut draw calls; WebGPURenderer has a WebGL2 fallback but is not yet a safe default for low-end hardware without testing; stats-gl is the profiling tool.

### Cited Findings
- `WebGPURenderer` uses WebGPU by default with a WebGL 2 backend fallback; compute features should be avoided if the WebGL2 fallback is required — [three.js WebGPURenderer manual](https://threejs.org/manual/en/webgpurenderer), [forum](https://discourse.threejs.org/t/webgpurenderer-forcewebgl-true-vs-webglrenderer/87805/2).
- A forum report of a significant performance drop and shadow quality regression for WebGPU r182 vs WebGL r170 exists — [three.js forum](https://discourse.threejs.org/t/webgpu-significant-performance-drop-and-shadow-quality-regression-in-r182-vs-webgl-r170/89322.md). Single report, unverified.
- InstancedMesh: many copies of one geometry+material in one draw call; BatchedMesh: different geometries sharing one material via multi-draw; BatchedMesh can lose to plain meshes if extra vertex counts outweigh draw-call savings, and per-object culling/sorting cost CPU — [BatchedMesh docs](https://threejs.org/docs/pages/BatchedMesh.html), [forum: choose between](https://discourse.threejs.org/t/how-to-choose-between-instancedmesh-and-batchedmesh/81221), [forum: CPU drop](https://discourse.threejs.org/t/significant-performance-drop-and-high-cpu-usage-with-batchedmesh/67324).
- KTX2Loader needs a wasm transcoder and detects GPU format support (texture memory/bandwidth, not draw calls) — [three.js KTX2Loader usage (secondary)](https://www.ui-skills.com/skills/cloudai-x/threejs-performance).
- stats-gl (`stats-gl`, README at 4.2.3): `new Stats({ trackGPU: true }); stats.init(renderer)`; GPU timing needs EXT_disjoint_timer_query_webgl2 or WebGPU timestamp queries; Safari needs a WebKit feature flag; a forum post says r181 broke stats-gl with WebGPU, possibly outdated — [stats-gl README](https://cdn.jsdelivr.net/npm/stats-gl@4.2.3/README.md), [forum](https://discourse.threejs.org/t/webgpu-r181-fyi-stats-gl-no-longer-compatible-with-webgpu/87944).

### Inferences
- Baseline on WebGLRenderer (WebGL2) for GTX 1060/iGPU/Chromebook reliability; offer WebGPU opt-in behind a flag.
- Budget draw calls by instancing foliage/rocks per material; avoid BatchedMesh unless profiling proves a win on target hardware.

### Gaps
- No sourced numbers for shadow-map/cascade cost, SSAO/bloom cost, dynamic resolution scaling, LOD benefit (one forum thread questioning LOD benefit exists: [forum](https://discourse.threejs.org/t/when-is-it-actually-beneficial-to-use-lod-in-three-js-for-performance/87697/11), not read), Spector.js, meshopt vs Draco, baked AO.
- Latest three.js release notes (r181-r187) not read; WebGPU Safari/Firefox support status unverified.

## Stylized look without large assets

### Takeaway
Not researched with sources.

### Cited Findings
- None.

### Inferences
- three.js MeshToonMaterial with a DataTexture gradient map, vertex colors, and onBeforeCompile triplanar noise are standard approaches (general knowledge, unverified).

### Gaps
- Everything in this question.

## Multiplayer: PeerJS/WebRTC, sync, voice, TURN

### Takeaway
PeerJS 1.5.5 works for host-authoritative 4-player rooms, but two symmetric-NAT peers cannot connect without TURN; Metered Open Relay (free account, 20 GB/month) is a verified free TURN option.

### Cited Findings
- PeerJS FAQ: default PeerJS Cloud handles signaling free; a small percentage of users are behind symmetric NATs; two such users cannot connect without a TURN relay — [PeerJS FAQ](https://peerjs.com/client/faq).
- Metered Open Relay: 20 GB free TURN/month, needs free account and API key; free plan endpoint is `standard.relay.metered.ca` (global.* is paid); copy the ICE array from the dashboard or fetch via credentials API; old static `openrelayproject` credentials are likely obsolete — [Metered Open Relay](https://metered.ca/tools/openrelay/), [dev.to guide](https://dev.to/alakkadshaw/how-to-use-turn-server-with-peerjs-6eb), [Metered docs](https://www.metered.ca/docs/llms-turn-server.txt).
- ExpressTURN has a PeerJS integration doc — [ExpressTURN](https://www.expressturn.com/docs/peerjs). Cloudflare Realtime TURN exists — [Cloudflare docs](https://developers.cloudflare.com/realtime/turn/index.md). Free-tier terms for both not verified.
- Failure-rate figures are weak: one practitioner ~0.5% overall call failure; a low-quality article claims 20-25% for STUN-only — [Fippo/Medium](https://medium.com/@fippo/what-kind-of-turn-server-is-being-used-d67dbfc2ff5d), [dev.to](https://dev.to/metered-video/what-is-a-turn-server-traversal-using-relays-around-nat-28fg). Contradictory and unreliable.
- Pass TURN via PeerJS `new Peer({ config: { iceServers: [...] } })` — described in [dev.to PeerJS TURN guide](https://dev.to/alakkadshaw/how-to-use-turn-server-with-peerjs-6eb).

### Inferences
- A free TURN key shipped in a static client is extractable; quota abuse is possible. Consider a user-supplied key option, or accept the risk with the 20 GB cap.
- A TURN relay fallback is an inherent requirement for school networks (often restrictive); expect some failures even with it (port 443/TLS TURN helps).

### Gaps
- No sourced material on snapshot compression, interpolation, rope/ragdoll sync, PannerNode proximity voice, PeerJS Cloud reliability/rate limits, or room-code design.

## Audio (Web Audio synthesis)

### Takeaway / Cited Findings / Inferences
- Not researched.

### Gaps
- No MDN/Web Audio sources gathered for procedural footsteps, wind, fire or music.

## Input/UX

### Takeaway / Cited Findings / Inferences
- Not researched.

### Gaps
- Pointer Lock API, Gamepad API, rebinding and mobile exclusion not covered; MDN pages not fetched.
