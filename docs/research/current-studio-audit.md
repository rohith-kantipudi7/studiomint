# Studio Mint: source audit for a professional design workflow

Audited: 8 December 2026. Read-only inspection of application source and test definitions. No browser sessions or tests were run for this audit. This document distinguishes working concept-planning features from the architecture needed for a whole-home studio product.

## Assessment

The application is a useful local, single-shell interior concept editor. It has genuine 3D geometry, physical wall apertures, editable furniture, raster/PDF references, partial ASCII DXF interchange, local saves, and real-time PBR rendering. The next large improvement should be a coherent building/design document model and dependable whole-project workflows. Additional surface detail alone will not resolve the current gaps.

## What already exists and should be retained

| Area | Verified source evidence | Important boundary |
| --- | --- | --- |
| Architecture | `src/architecture.js:createArchitecture`, `rebuild`, `addOpening`, `updateOpening` | Independent straight walls and four rectangular shell walls; no connected wall/room graph. |
| Precise editing | `src/scene.js:addWall`, `setObjectDimensions`, `setObjectElevation`; `src/cad.js:executeCadCommand` | Numeric transforms and wall dimensions work; `DIM` changes object size, it does not create an architectural annotation. |
| Drawing aids | `src/architecture.js:snapPoint`; `src/scene.js:rebuildGuides`, `drawWall` | Grid, endpoints, orthogonal constraint, and live length/angle; no midpoint/intersection/perpendicular/tangent/face snapping or persistent constraints. |
| Openings | `src/architecture.js:addDoor`, `addWindow`, `isBlocked` | Real holes, trim, handles, hinge choice, swing angle, overlap rejection, and basic walk collision; only one fixed door/window geometry family each. |
| Model imports | `src/scene.js:parseAsset`, `importModel` | GLB/self-contained glTF/OBJ source is embedded; model is edited as a root object and auto-fitted to a 5.5 m maximum extent. |
| Plans and CAD | `src/editor.js:pdfToImage`, `importFile`, `previewDxf`; `src/scene.js:preparePlan`; `src/cad.js:parseDxf`, `importDxf` | First PDF page rasterized; one reference plane; selected linework becomes walls. No room recognition, survey calibration, or CAD document preservation. |
| Materials | `src/catalog.js:MATERIAL_LIBRARY`; `src/scene.js:setSurfaceFinish`, `setMaterial`; `src/realism.js:MATERIALS` | Nine finish choices backed by four measured PBR profiles; no user PBR import, UV tools, editable material slots, or per-face wall assignment. |
| Rendering | `src/realism.js:installRealism`, `makeComposer`, `applyLighting`; `src/scene.js:capture` | HDRI, conventional shadows, SSAO, FXAA, three light presets, PNG capture up to 4096 px; no path tracing, adjustable light inventory, panorama export, or render queue. |
| Furniture | `src/catalog.js:FURNITURE_CATALOG`; `src/detailed-furniture.js:createDetailedFurniture` | Fourteen catalog records with richer geometry and one scanned chair; dimension edits stretch geometry rather than parametrically rebuilding joinery. |
| Persistence | `src/projects.js:saveProject`, `getProject`, `duplicateProject`; `src/scene.js:serializeProject`, `loadProject` | Complete local snapshots and embedded assets; saves replace the same project record, not named revisions or an audit log. |
| Deliverables | `src/cad.js:createDxf`, `createSvgPlan`; `src/presentation.js:createPresentation`; `src/catalog.js:downloadInventory` | Useful concept output, not an issued drawing set, editable moodboard, or project BOQ. |

## Twelve blockers, ordered by dependency

### 1. A durable design document model is missing — P0

**Evidence:** `src/scene.js:snapshot` stores `roomDimensions`, a flat `objects` list, one `floorPlan`, global `surfaceState`, and architecture openings. `src/architecture.js:serialize` has openings and four shell overrides. `src/projects.js:saveProject` puts one current record per project ID. Neither schema has levels, room polygons, connected wall nodes, surface IDs, annotations, options, or named revisions.

**Implement:** A versioned document schema with stable IDs for project → building → levels → wall graph → rooms/slabs/ceilings → hosted openings → component instances/material assignments → drawing annotations/cameras. Keep source asset IDs independent of instances. Add explicit migration from existing v2 `.mint.json`, validation, and transaction boundaries before adding many more object types.

**Done when:** Existing projects migrate without losing imports, dimensions, materials, openings, or cameras; the same document can render/edit/export without reading mesh geometry back as the only design source. Opening an old save and re-exporting passes a semantic roundtrip comparison.

### 2. Whole-home connected architecture is missing — P0

**Evidence:** `src/architecture.js:updateDimensions` always derives `shell-back/right/front/left` from one width/depth. `registerCustomWall` stores independent wall groups. `rebuild` generates each wall independently. `src/scene.js:addWall` converts two points to midpoint/rotation/length. There is no shared endpoint graph, T/X-junction splitting, join mitres, automatic room detection, or floor polygon generation. `getStats` calculates area as width × depth.

**Implement:** Shared wall nodes/edges, endpoint drag/stretch, intersection splitting, corner/T/X joins, wall types and reference lines, polygon room detection, room names and usable/net/gross area, polygon floors/ceilings, room-specific finishes. Support L-shaped and open-plan layouts before claiming whole-home design.

**Done when:** Draw a two-bedroom L-shaped apartment with shared partitions; move a junction once and all connected walls, room outlines/areas, trims, hosted openings, and quantities update without overlaps or gaps.

### 3. Recovery and project continuity are insufficient — P0

**Evidence:** `src/editor.js:markDirty` marks state but does not schedule durable saves; `close` hides the editor without saving. `saveCurrent` is explicit, with some save-before-replace flows. `src/projects.js:saveProject` overwrites current state. `src/scene.js:commit` retains at most 70 in-memory snapshots; imports reset history. There is no crash recovery, version diff/restore, tab conflict detection, or durable undo journal.

**Implement:** Debounced transactional autosave, recoverable drafts, visible saving/offline/error state, snapshot checkpoints, named design options/revisions, duplicate/restore/compare, backup reminders and quota management. Preserve explicit save/export and local-first use.

**Done when:** Simulated abrupt reload during a long edit recovers the latest completed transaction; competing tabs cannot silently overwrite each other; restoring a revision also restores source assets and settings.

### 4. Scale-correct import and editable asset workflows are partial — P0

**Evidence:** `src/scene.js:parseAsset` recentres every model and sets `fittingScale = 5.5 / max(size)`. This is a presentation fit, not physical source-scale preservation. glTF hierarchy/materials are retained for rendering, but `register` creates one record and `pick` resolves hits to its root `objectId`. Whole-model finish overrides affect all primary model materials. External glTF assets are rejected; OBJ `.mtl`, Draco, and Meshopt are not loaded. `preparePlan` fits an image into the current shell; UI supplies percentage scale, not a measured two-point calibration.

**Implement:** Import preview/wizard for units, up axis, pivot/origin, known dimension, bounding box, and material/texture report; preserve glTF metre units by default with an explicit fit option. Add component hierarchy/subselection, per-slot material editing, replacement/relinking, reusable personal library, validation and cancellation. Add two-point reference calibration, multipage PDF choice, multiple level-specific references, locked origin/rotation, and DXF linework-as-reference separate from structural conversion. Add decompression/sidecar/package support deliberately; native DWG/SKP/RVT require a separately evaluated conversion strategy.

**Done when:** A 900 mm supplier chair imports at 0.9 m; a 10 m building imports at 10 m; one material slot can change without recoloring other parts; a measured 4200 mm plan span matches new CAD geometry and survives save/load.

### 5. CAD editing and annotation workflows are incomplete — P1

**Evidence:** `src/scene.js:selectObject` has one selected root/shell ID; `setTool` supports select/move/rotate/wall. `src/architecture.js:snapPoint` implements endpoints/grid and orthogonal projection only. `src/cad.js:executeCadCommand` exposes basic create/transform operations. `DIM` is a size command. There is no selection rectangle, group/component editing, align/distribute, offset/trim/extend, mirror/array, constraint solver, dimension entity, or annotation model. `rebuildGuides` labels the shell in metres even when UI display units differ.

**Implement:** Multiselect/box selection; move/copy with a base point and distance; wall endpoint grips; offset/trim/extend/split/join; align/distribute/mirror/array; component groups; midpoint/intersection/nearest/face/perpendicular snaps with zoom-aware thresholds; configurable angle snaps. Add associative linear/aligned/angular/chain dimensions, text/leaders, room/door/window tags, symbols, lineweight/hatch styles, and consistent m/mm/feet-inch display.

**Done when:** A designer can revise a real plan largely through pointer grips and typed distances; linked dimensions and tags update with geometry; units are consistent across canvas, inspector, CSV, DXF, and drawings.

### 6. Real building levels and construction elements are missing — P1

**Evidence:** There is one global `roomDimensions`, ground placement plane, and camera eye height. `src/architecture.js:updateDimensions` creates one rectangular ceiling. `isBlocked` clamps the camera to that shell. No level/elevation model, slab opening, stair, roof, column/beam, raised floor, shaft, or sloped ceiling entities exist.

**Implement:** Level manager (name, elevation, slab/ceiling thickness, height, visibility), duplicate level and underlay, level-specific wall graphs and references, stair/ramp families with rise/run/headroom checks, slab/ceiling voids, structural columns/beams, bulkheads/false ceilings, niches, shafts, and later roofs/site elements as scope requires.

**Done when:** A duplex with a stair void can be designed, viewed one floor at a time or together, walked between valid elevations, and exported with correct level plans/sections.

### 7. Parametric interior systems and the product library are too narrow — P1

**Evidence:** `src/catalog.js:FURNITURE_CATALOG` contains 14 records. Kitchen, bath, sanitaryware, appliances, wardrobes, modular storage, switches/sockets, HVAC, and most lighting families are absent. `src/scene.js:setObjectDimensions` changes axis scale; it does not recompute panel thickness, shelf spacing, fittings, or module rules. `src/detailed-furniture.js:createDetailedFurniture` is a type-specific procedural library, not a cabinet design model.

**Implement:** Curated, licensed studio library with supplier/SKU/dimensions/tags/variants; reusable assemblies; parameter-driven cabinets/wardrobes/kitchens with panels, carcass thickness, shutters, drawers, plinths, fillers, handles, countertops and cutouts; sanitary/appliance families and installation clearances. Preserve true material slots and thumbnail generation. Start with the studio's actual supplier set rather than a large undifferentiated catalog.

**Done when:** Design an L-shaped kitchen with a corner unit, sink cutout, hob, end panels and fillers; changing run dimensions rebuilds modules without stretching panel thickness; the schedule matches instances and variants.

### 8. Surface design and material specification are partial — P1

**Evidence:** `src/realism.js:MATERIALS` has four hard-coded texture sets with shared repeat values. `src/architecture.js:setWallSurface` applies a whole shell-wall material; custom walls likewise use one primary wall material. `src/scene.js:setSurfaceFinish` targets shell groups/whole selected objects. No independently identified inside/outside wall faces, finish zones, UV manipulation, texture upload, tile layouts, or physical product metadata exist.

**Implement:** Per-face/part finish selection, custom PBR library (basecolor, normal, roughness, metalness, opacity/transmission), physical texture dimensions, UV rotation/offset/repeat, grain direction, match/copy finish, tile/plank layout with grout, skirting/trim profiles and finish zones. Store supplier code, size, price unit, coverage and wastage rules.

**Done when:** Adjacent rooms can have different finishes on the two sides of a shared wall; a 600 × 1200 mm tile remains physically scaled when the room changes; a finish schedule identifies exact surfaces and products.

### 9. Lighting and final visualization remain concept-grade — P1

**Evidence:** `src/realism.js:applyLighting` changes fixed day/golden/night light values, an HDR environment and fixed window/ceiling area lights. Window-bounce placement follows room dimensions, not every opening. `makeComposer` adds SSAO/FXAA; there is no indirect light solver, reflection/path tracing pipeline or render jobs. `src/scene.js:capture` synchronously exports a PNG with independent 4096 px width/height caps. Walkthrough exists, but no panorama capture, connected tour, video path, or furniture collision/navigation mesh.

**Implement:** Designer-placeable sun/area/point/spot/strip lights with IES/intensity/temperature, fixture/light linkage, per-room lighting scenes, sun orientation/time/location and HDR rotation, physical camera/framing controls. Benchmark progressive path tracing or a render worker/service against the existing fast viewport, with progress, cancellation, convergence/noise targets and asset-ready validation. Add correct equirectangular panoramas, multi-point tours/hotspots, saved camera sets, batch render/history and later camera-path video.

**Done when:** Day/night renders of a bathroom, kitchen and living room show credible indirect light, reflections/transmission and contact; a moved/added window affects light placement; repeat renders use the saved geometry/material/camera state; 360° output has no seams and shares the same design revision.

### 10. Drawings, specifications and pricing are incomplete — P1

**Evidence:** `src/cad.js:createDxf` exports independent wall polygons, simple opening symbols, rectangular furniture footprints and a title; it does not preserve a CAD document or output associative dimensions. `createSvgPlan` emits one plan with per-wall labels, fixed-format title and metre units. Door export paths use a fixed hinge/open direction instead of the saved hinge/angle. `src/editor.js:exportDesign` fixes SVG scale at 1:50. `src/presentation.js:createPresentation` creates one fixed PNG composition. `src/catalog.js:getInventory` omits imported models and uses hard-coded per-type indicative allowances; finish/SKU variants are not separate groups.

**Implement:** A sheet/document model with named views, selectable scale/paper size/title block, dimensions/tags/legends, drawing revisions and vector PDF; plans, reflected ceiling plan, flooring/material plan, internal elevations and sections; coordinated door/window/finish/furniture/cabinet schedules. Link takeoffs to semantic entities (wall/floor areas minus openings, lengths, modules, fixtures) with rates, units, labour, wastage, tax, exclusions and editable supplier items. Add a real editable moodboard with images, product cutouts, finishes, notes and layout.

**Done when:** One revised doorway updates the 3D model, plan swing, elevations, dimensions, door schedule and quantities; A3 1:50 prints at verified scale; a revision-branded PDF package and priced bill of quantities refer to the same document snapshot.

### 11. Studio/client workflow and publication controls are absent — P2 (local design work can ship before cloud)

**Evidence:** `src/projects.js` implements browser IndexedDB, with no account/workspace/role/comment/share/approval or server API. `src/main.js` uses concept/reference portfolio content; the brief is downloaded locally rather than submitted to a studio backend. There is no project/client phase model connecting brief, site survey, options, review, approved design and issue package.

**Implement:** Project/client metadata, brief and site-measure checklist, option comparison and approval status locally first. Add authenticated studio workspaces, roles, server asset/project storage, versioned read-only share links, pinned 2D/3D comments, review tasks, approval/rejection/signoff and revision audit. Concurrent editing should follow version/conflict management, not precede it. Replace concept portfolio with owned case studies and add a real enquiry/consultation pipeline before publication.

**Done when:** A client can review a specific revision without editing the source, pin a request to a view/object, approve an option, and receive a matching final package; the studio can revoke access and trace who changed/approved what.

### 12. Scale, quality gates and maintainability need a product-level foundation — P0 architecture work; ongoing thereafter

**Evidence:** `src/scene.js` combines original room construction, furniture, materials, importing, editing, history, cameras and serialization in one large module; `src/editor.js` combines DOM markup, application state, dialogs and workflows. Source validation caps project objects at 250, positions to ±30 m, model imports to 50 MB, portable documents to 120 MB, openings to 200 and history to 70 states. DXF conversion caps at 200 imported wall pieces and treats curves as segments, consuming that budget quickly. Embedded base64 assets and full snapshots are easy to transfer but expensive for larger scenes. Existing tests exercise the implemented single-shell workflows; they do not prove room topology, large project performance, a visual quality target or print correctness.

**Implement:** Separate semantic document/commands from Three adapters and UI; typed schemas and migrations; content-addressed binary asset storage; workers for heavy parsing/geometry/render tasks; model/texture statistics and optimization (instances/LOD/texture compression/BVH as measured); spatial picking/snapping; render-on-demand and GPU resource budgets. Establish representative apartment/duplex/kitchen import fixtures, device performance budgets, geometric invariants, migration/recovery/import-correctness tests, visual reference scenes and cross-browser/accessibility/touch acceptance.

**Done when:** A documented, representative whole-apartment project remains usable on agreed target hardware, save/load/import errors recover safely, repeated scene switching/importing does not leak GPU resources, geometry/print invariants pass, and a reviewer signs off reference renders. Set exact object/triangle/frame-time budgets from measured fixtures rather than merely raising the 250-object limit.

## Suggested dependency order

1. **Preserve and harden:** freeze sample v2 projects, import/texture fixtures and current workflows; add schema migrations, autosave/recovery and scale-correct import. No existing import/export feature should be removed to make room for new UI.
2. **Build the architectural core:** connected wall graph, room polygons, face IDs and associative edits; derive views/quantities from it. Then add levels and construction elements.
3. **Make detailed interiors productive:** multiselect/CAD tools, robust placement and hosted objects, parametric kitchen/wardrobe systems, studio product library, face-based materials and editable lighting.
4. **Produce reviewable outputs:** associative annotations, elevations/sections, sheet/PDF output, coordinated schedules/BOQ, editable moodboards, camera sets, high-quality rendering and 360 tours.
5. **Run the studio process:** design options, client review/approval, cloud project/asset storage, access control and later concurrent editing/AI assistance. AI floor-plan recognition should create reviewable semantic geometry and confidence/correction controls after the architectural model is dependable.

## Minimum acceptance project before calling this a professional studio workspace

Use an actual measured two-bedroom apartment plan with a nonrectangular boundary, shared partitions, kitchen, bath, balcony and at least two distinct finish zones. Calibrate/import it, construct and name all rooms, modify a shared wall/opening, furnish from a mix of catalog and measured supplier models, produce a modular kitchen, create daylight/evening views and a panorama, compare two options, recover from a forced reload, and export a coordinated scaled PDF/drawing set plus real quantities. Every stage must retain physical scale and the same source revision. A separate duplex fixture should verify levels/stairs/voids before advertising multilevel design.
