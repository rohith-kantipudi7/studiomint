# Studio Mint — implementation todo

Prepared: **8 December 2026**. Status: **prioritized product backlog; the completed public-site experience is recorded below**.

## Completed public-site experience

- [x] Replace the long scrolling public page with four viewport scenes, masked/depth arrivals, direct navigation, keyboard controls and one-gesture scene changes.
- [x] Keep the existing quotes verbatim, shorten supporting copy, remove the FAQ and retain concept directions and a matched-camera before/after study.
- [x] Keep public design-studio exposure to a small team link; public browsing loads no internal editor modules or project API.
- [x] Provide mobile panel overflow, reduced-motion controls, adaptive 3D and a photographic fallback.
- [x] Split the internal team app into its own build and authenticated Node service, independently deployable from the public site.
- [x] Add first-admin setup, invitation-only team membership, persistent sessions, shared project saves, revision conflict protection and portable backup/session-expiry recovery.

The design-engine tasks below retain their individual completion criteria; the public-site changes do not mark those tasks complete.

## What needs to change

Studio Mint needs to support the work of an interior and architecture studio: measured site information -> accurate building model -> detailed interior options -> client review -> coordinated drawings, renders, specifications, and quantities.

The current application is a local single-shell concept editor. Its genuine 3D geometry, imports, openings, materials, cameras, and saves provide a useful starting point. The largest gaps are connected architectural geometry, dependable physical scale, detailed interior systems, and coordinated project outputs. More visual effects alone will not complete that workflow.

The assumed product is Studio Mint's own browser workspace for its designers, supported by a public studio website and a controlled client review experience. A public software marketplace and native apps are later options.

## Research and evidence

Official public product pages and help/tutorial pages were reviewed. Public documentation is evidence of a documented workflow; it does not establish paid feature availability, performance, render quality, or account behavior through hands-on testing. No paid editor or collaborative session was tested.

| Reference | What we should learn from it | Detailed evidence |
| --- | --- | --- |
| [Planner 5D](https://planner5d.com/) | Whole-home planning; an import/correction workflow; reusable models; moodboards; rendered presentations and 360 delivery; professional project workflow. | [Planner 5D research](docs/research/planner5d.md) |
| [Coohom](https://www.coohom.com/in) | Precise placement; room/surface tools; cabinetry and ceilings; material parts; lighting schemes; render production and project deliverables. | [Coohom research](docs/research/coohom.md) |
| [SmartDraw](https://www.smartdraw.com/floor-plan/interior-design-software.htm) | Scaled plans; wall-attached elements; dimension guides; annotation/layers; reusable data-rich symbols; drawing and quantity handoff. | [SmartDraw research](docs/research/smartdraw.md) |
| Current source | Actual implementation and its boundaries, rather than feature labels. | [Source audit with functions and limits](docs/research/current-studio-audit.md) |

These references contribute different strengths. SmartDraw's scaled drafting is not evidence of a photorealistic renderer; a 3D viewport is not evidence of a complete construction document system. Studio Mint should define and verify each capability separately.

## Current gap map

| Design area | Current state | Required outcome |
| --- | --- | --- |
| Whole-home modeling | One rectangular shell plus independent wall segments; room area is width × depth. | Connected walls, arbitrary room boundaries, shared partitions, rooms and levels. |
| CAD editing | Exact values, basic commands, endpoints/grid/ortho. `DIM` resizes an object. | Productive grips/constraints/selection; associative drawing dimensions and annotations. |
| Imported models | GLB/embedded glTF/OBJ work; root editing; automatically fitted to a 5.5 m extent. | Preserve physical source size; hierarchy/parts, materials, validated reusable assets. |
| Reference plans | One image or first PDF page; percentage scaling and manual tracing. | Measured calibration, page/level choice, multiple registered underlays, editable conversion later. |
| Doors/windows | Real cutouts and detailed geometry; limited families. | Wall-hosted drag placement, more families, consistent edits and symbols across every output. |
| Furniture/joinery | Fourteen catalog entries; size edits stretch geometry. | Studio product catalog and parameter-driven kitchens, wardrobes, bathrooms, and assemblies. |
| Materials | Nine finish choices; four measured PBR texture profiles; broad assignment targets. | Individual wall faces/parts/zones, physical texture size, paving, supplier specifications. |
| Lighting/realism | Real-time PBR/HDRI/shadows/SSAO/FXAA with presets. | Editable fixtures and lighting scenes; measured visual quality; a separate final-render workflow. |
| Walkthrough | Local navigation and saved cameras. | Shareable 360 panoramas/tours tied to a design revision. |
| Presentations | Fixed PNG board and palettes. | Editable moodboards, material/product selections, options, and reusable presentation layouts. |
| Drawings | Partial ASCII DXF and a fixed-format 1:50 SVG plan. | Coordinated plans, elevations/sections, annotations, sheets and verified vector PDFs. |
| Quantities | Indicative catalog furniture allowances in CSV; imported models omitted. | Actual products, finish takeoffs, joinery/fixture schedules, transparent costs and exclusions. |
| Project/client work | Local explicit saves and duplicate projects. | Recovery, revisions/options, structured brief/survey, reviews, approvals, and issued packages. |

## Preserve throughout the work

The following existing capabilities must remain available and have representative regression coverage:

- GLB, self-contained glTF and OBJ import; PNG/JPG/WebP/PDF plan import; ASCII DXF import.
- Manual tracing, plan alignment/opacity, real door/window apertures, furniture and finish customization.
- Numeric dimensions, elevation, transforms, cameras, existing shortcuts, undo/redo, hide/lock and mobile access to all tools.
- Local project storage, dashboard, complete embedded `.mint.json` backup/restore, and existing version 2 projects.
- PNG views, presentation boards, CSV schedules, SVG plans and DXF exports.

New schemas and storage may change their implementation, but existing user projects and source assets must migrate without silent loss.

## Priority and completion rules

- **P0:** dimensional correctness, data protection, or a foundation whose absence would force substantial rework.
- **P1:** essential design and documentation workflows for Studio Mint's first production release.
- **P2:** deeper studio production, client delivery, and scaling after the core works.
- **P3:** expansion features after the professional workflow is proven.

Each unchecked item below represents new work. Existing partial functionality is described in the gap map. A task is complete only when its completion check passes on a saved project, including save/reload where relevant. Dependencies refer to the IDs below; items in independent tracks can be delivered in parallel.

## F. Correctness, document model, and continuity

**Start here.** Source evidence: `src/scene.js:parseAsset/snapshot/commit/loadProject`, `src/architecture.js:serialize`, `src/projects.js`, `src/cad.js:createDxf/createSvgPlan`.

- [ ] **F01 · P0 · Preserve physical model scale.** Remove unconditional fit-to-5.5 m as the import default. Keep fitting as an explicit placement choice; add units, up-axis, source origin/pivot, size preview and a known-dimension override. **Done when:** a 0.9 m supplier chair and 10 m building retain those dimensions through import, duplication, export and reload. Dependency: F03 fixtures.
- [ ] **F02 · P0 · Make current outputs agree with the design.** Audit SVG/DXF opening symbols against saved hinge, direction and angle; fix metre-only canvas labels; distinguish object sizing from dimension annotations in command help. **Done when:** opposite hinges, non-90° swings and m/mm/feet displays match the same saved test model in viewport and supported exports. Dependency: F03.
- [ ] **F03 · P0 · Freeze compatibility and dimensional fixtures.** Save representative v2 projects containing each current import type, independent finishes, openings, dimensions, cameras and render settings. Include known-unit supplier models and a measured plan. **Done when:** automated semantic comparisons detect asset loss, scale drift, lost materials, or changed opening/camera values during future migrations.
- [ ] **F04 · P0 · Introduce a versioned semantic design document.** Represent stable IDs for buildings, levels, wall nodes/edges, rooms, surfaces, hosted openings, component instances, assets, materials, lights, cameras and annotations. Generate Three.js objects from that document. **Done when:** v2 saves migrate without losing current data and the document can drive both 2D and 3D/export adapters. Dependency: F03.
- [ ] **F05 · P0 · Use atomic design commands.** Make pointer tools, inspector edits, CAD commands and imports use the same validated transactions. Commit one user operation once; roll back failed changes; support grouped undo/redo without relying solely on full mesh snapshots. **Done when:** a wall move and its affected openings/rooms undo and redo as one operation. Dependency: F04.
- [ ] **F06 · P0 · Add autosave and crash recovery.** Save recoverable drafts after completed transactions; show saving/saved/offline/failure states; protect against conflicting browser tabs and storage exhaustion. Retain explicit save and portable backup. **Done when:** a forced reload recovers the last completed edit and a second tab cannot silently overwrite a newer revision. Dependencies: F04–F05.
- [ ] **F07 · P0 · Separate reusable assets from design instances.** Store deduplicated binary assets and material resources by content identity; preserve a complete portable project package; add resumable/cancellable parsing and safe cleanup. **Done when:** ten instances share one asset, deleting one does not break others, and a failed import leaves the existing project usable. Dependencies: F04–F05.
- [ ] **F08 · P0 · Establish maintainable engine and performance boundaries.** Separate document/geometry/commands/import/render/storage/UI responsibilities. Measure representative apartments on agreed hardware, then set object/triangle/texture/memory budgets and use workers/instances/LOD where measurements justify them. **Done when:** import/edit/save/render switching has recorded timings, no sustained resource growth, and limits are explained with recovery options. Dependencies: F03–F07; ongoing through releases.

## A. Architecture that behaves as a building

**Depends on F04–F05.** Reference workflows: SmartDraw connected wall/room editing; Coohom room, structure, floor and ceiling tools; Planner 5D whole-home planning. These tasks supply the model used by quantities, lighting, and drawings.

- [ ] **A01 · P0 · Build a connected wall graph and junction solver.** Shared endpoints, automatic split at intersections, L/T/X joins, reference lines, thickness and clean mitred/butt junctions. **Done when:** moving a shared corner updates every attached wall without doubled faces, gaps or overlapping trims.
- [ ] **A02 · P1 · Detect and manage actual rooms.** Derive polygon boundaries, holes and adjacency; name/number rooms; calculate net and gross areas by an explicit rule; generate matching floor/ceiling surfaces. **Done when:** an L-shaped two-bedroom apartment has correct independent room areas that update after moving a partition. Dependency: A01.
- [ ] **A03 · P1 · Make wall edits preserve design intent.** Endpoint/edge stretch, split/merge, thickness/reference-side edits, room resize, and hosted-opening anchoring. Define what remains fixed and preview conflicts before applying. **Done when:** shortening a wall either retains valid openings and updates adjacent rooms or explains the conflict without deleting work. Dependencies: A01–A02.
- [ ] **A04 · P1 · Model wall types and identifiable faces.** Interior/exterior/partition types, construction thickness, inside/outside surface IDs, finish layers, baseboards and cornice profiles. **Done when:** opposite sides of one shared partition have different finishes and correct areas/trim lengths. Dependencies: A01–A02.
- [ ] **A05 · P1 · Expand wall-hosted opening families.** Single/double/sliding/pocket doors; open passages; fixed/sliding/casement windows; editable frame, reveal, sill, swing and trim parameters. Add wall-hover placement and flip controls. **Done when:** every family maintains its host, aperture, plan symbol and schedule through wall edits. Dependencies: A03–A04.
- [ ] **A06 · P1 · Add levels and vertical relationships.** Level names, elevations, slab/ceiling thickness, storey heights, active-level editing, duplicate level, underlay and visibility. **Done when:** a two-level building saves/reloads with separate references, rooms, furniture and elevations. Dependencies: A02–A04.
- [ ] **A07 · P1 · Add actual structural and interior envelope elements.** Columns, beams, shafts, niches, polygon slabs/voids, raised floors, bulkheads and stepped/sloped ceilings with physical dimensions. **Done when:** columns and a ceiling recess appear consistently in plan/section/3D and affect surfaces/quantities. Dependencies: A04/A06.
- [ ] **A08 · P2 · Add stairs, ramps and railings.** Parameter-driven flights/landings, rise/run, headroom/clearance checks, floor openings and level connections. **Done when:** a duplex stair fits its void, has correct plans/sections and supports elevation-aware navigation. Dependencies: A06–A07.
- [ ] **A09 · P3 · Extend to the studio's required exterior scope.** Roof planes, overhangs, terraces, facade assemblies, site boundary and simple terrain. Define supported building types first. **Done when:** a selected real Studio Mint exterior project can be modeled and documented without fake interior-wall workarounds. Dependencies: A06–A08.
- [ ] **A10 · P2 · Support curved and non-orthogonal boundaries.** Arc walls, editable radius/sweep, tangent junctions, hosted curved-wall openings where supported, and matching curved floor/ceiling edges. Define the analytic-versus-tessellated representation for export. **Done when:** a curved reception wall has stable dimensions, continuous finishes, correct areas and an explicit CAD export tolerance. Dependencies: A01–A05/D02/M03.

## D. Precise and productive drafting

**Depends on F05/A01.** Existing exact numeric fields remain useful; the goal is to make complete plan revisions efficient. SmartDraw's distance guides and annotations and Coohom's placement/array tools are relevant references.

- [ ] **D01 · P1 · Add inline editing and geometric grips.** Drag wall endpoints/edges and opening positions; type a length/offset/angle during the operation; show ghost geometry and confirm/cancel. **Done when:** common room and doorway revisions can be completed directly on the plan with visible exact values. Dependency: A03.
- [ ] **D02 · P1 · Expand snapping and constraints.** End/mid/intersection/nearest/perpendicular/parallel/face snaps, polar tracking, axis locks, temporary guides and zoom-aware thresholds. Keep geometric tolerance separate from display precision/grid spacing. **Done when:** a typed, snapped wall remains exact at different zooms and does not jump to hidden geometry.
- [ ] **D03 · P1 · Add selection and assembly tools.** Box/crossing/multiselect, groups/components, nested isolation, local/world axes, pivot/base-point moves, copy/paste and copy between rooms/levels. **Done when:** a dining assembly moves or duplicates as a group while individual parts remain editable. Dependencies: F04–F05.
- [ ] **D04 · P1 · Add common CAD modification tools.** Offset, trim, extend, split/join, mirror, align/distribute, linear/rectangular/polar arrays and move/copy by distance. **Done when:** a partition revision and an evenly spaced downlight layout require no manual coordinate arithmetic. Dependencies: A01/D02–D03.
- [ ] **D05 · P1 · Add associative dimensions.** Linear/aligned/angular/chain dimensions, opening offsets and editable dimension placement/style; stable references to geometry; m/mm/feet-and-inches formatting. **Done when:** changing a wall or opening updates its dimensions in plan, sheets and exports. Dependencies: F04/A03. This is separate from today's `DIM` sizing command.
- [ ] **D06 · P1 · Add architectural annotations and real drawing layers.** Room tags, door/window IDs, text, leaders, elevation/section markers, hatches, lineweights, and model-vs-paper annotations. Layers need names, visibility, lock and print styles independent of the object list. **Done when:** furniture, demolition, lighting, power and dimensions can be issued in distinct clear views. Dependencies: F04/D05.
- [ ] **D07 · P1 · Add clearance and conflict inspection.** User-defined furniture access, door-swing, circulation, kitchen appliance and fixture clearances; show warnings and deliberate overrides. **Done when:** a blocked door or unusable aisle is visible and measured without preventing intentional design exploration. Dependencies: A05/D03. Regional compliance is a separate reviewed scope.
- [ ] **D08 · P1 · Provide accurate editable 2D representations.** Catalog symbols and imported-object footprints, opening swings and cut-plane rules; use geometry-derived bounds or authored symbols with correct scale/rotation. **Done when:** a product's plan view remains aligned to its 3D instance and does not reduce every item to an ambiguous rectangle. Dependencies: A05/C01/I04.
- [ ] **D09 · P2 · Add scoped custom geometry tools.** Planar sketches with lines/arcs, closed profiles, push/pull/extrude, openings/booleans, edge treatments and reusable components for bespoke studio details. **Done when:** a designer creates an arched niche and custom reception desk with editable dimensions, material slots, valid exported geometry and one-step undo per operation. Dependencies: F04–F05/A04/D02–D03/I04. Define supported operations and robust failure behavior before expanding toward general solid modeling.
- [ ] **D10 · P2 · Add persistent dimensional constraints.** Lock selected lengths/angles, parallel/perpendicular relationships and equal spacing; expose conflicts and explicitly choose what can move during a dimension-driven edit. **Done when:** resizing a constrained room retains its intended relationships or explains why the requested change cannot be solved. Dependencies: A03/D01–D05/F05. Temporary snaps alone do not provide persistent constraints.

## I. Import, calibration, and interoperability

**Retain all current formats.** Planner 5D's documented import review/My Items workflow and SmartDraw's reference-line calibration are useful benchmarks. Advanced formats require an evaluated parser/conversion strategy.

- [ ] **I01 · P1 · Calibrate plans by a known measurement.** Pick two points, enter true length/unit, rotate to an axis and verify a second independent distance; lock/move the underlay and persist calibration. **Done when:** a 4200 mm reference span matches 4.2 m geometry after save/reload. Dependencies: F04–F05.
- [ ] **I02 · P1 · Support multipage and multiple registered references.** Page thumbnails/selection, page-specific calibration, cropped regions, per-level assignment, visibility/opacity and revision replacement. **Done when:** ground/first-floor PDF pages align independently while the old reference can be compared. Dependencies: I01/A06.
- [ ] **I03 · P1 · Preserve CAD linework before converting it.** Keep layers, units, block transforms, curves, coordinates and supported annotations as a reference drawing; explicitly choose wall centerlines vs outlines, thickness, joins and level for conversion. Report unsupported entities and conversion counts. **Done when:** a plan containing furniture arcs and dimensions does not turn them into walls or silently truncate the result. Dependencies: F04/A01/I01.
- [ ] **I04 · P1 · Expose model hierarchy and material slots.** Select/isolate named child parts; edit one finish without recoloring the whole model; retain source transforms, textures and reusable component identity. **Done when:** chair upholstery changes while its timber frame and all other instances remain as intended. Dependencies: F01/F04/F07.
- [ ] **I05 · P1 · Add an import review and repair workflow.** Bounding-box/unit/pivot preview, triangle/material/texture summary, missing-file report, progress/cancel/retry, place-at-cursor and safe replace/relink. **Done when:** a failed import is recoverable and replacing a supplier asset preserves chosen instance placement and metadata. Dependencies: F01/F07/I04.
- [ ] **I06 · P2 · Extend open-format packaging deliberately.** External glTF buffers/textures, OBJ+MTL/textures, packaged ZIP input, Draco/Meshopt and texture compression where appropriate. Validate archive paths, resource sizes and unsupported data. **Done when:** representative packaged supplier assets import with complete materials and clear errors for unsupported content. Dependencies: F07/I05/F08.
- [ ] **I07 · P2 · Prove CAD interchange, then evaluate proprietary native formats.** Round-trip supported DXF entities/units/layers; evaluate DWG/SKP/RVT parsers/converters, licensing and server needs using the studio's actual files; publish a support matrix. **Done when:** supported drawings reopen at the same dimensions in an independent CAD viewer and unsupported formats are identified before upload. Dependencies: I03/O01–O03. Native formats remain a separate integration until proven.
- [ ] **I08 · P2 · Evaluate open IFC/BIM exchange separately.** Establish supported IFC versions and entity mappings for levels, spaces, walls, openings, products and property sets; preserve units, placements and external IDs. Distinguish geometry-only reference import from semantic editing/export. **Done when:** a real consultant IFC file has a documented supported scope and validated round trip or clearly reported one-way limitations. Dependencies: F04/A01–A07/I05. IFC is an open schema; parser capability and implementation effort still need evaluation.

## C. A usable studio catalog and custom interiors

**Depends on F04/F07, A02/A04 and I04.** Coohom's custom cabinetry and Planner 5D's reusable model catalog are more useful here than simply adding many decorative props.

- [ ] **C01 · P1 · Create Studio Mint's approved product library.** Stable product IDs, supplier/SKU, real dimensions, category/style/room tags, material variants, thumbnails/2D symbols, price basis, source and license. Start with products the studio uses. **Done when:** a designer can find and specify a real approved product and every instance remains linked to its chosen variant.
- [ ] **C02 · P1 · Add missing essential interior families.** Kitchen units/appliances, bath/sanitaryware, wardrobes, windows/curtains, switches/sockets, fixture lighting, HVAC and common joinery. **Done when:** one complete kitchen and bathroom can be designed without substituting generic storage boxes. Dependency: C01.
- [ ] **C03 · P1 · Make placement contextual.** Snap products to floors/walls/ceilings/worktops; wall alignment, distance-to-edge/centre input, elevation, orientation, collision hints and dimension locks. **Done when:** a washbasin, wall cabinet, pendant and countertop prop each retain the correct support surface. Dependencies: A04/D02/C01.
- [ ] **C04 · P1 · Build parametric cabinet/wardrobe components.** Carcass and panel thickness, bays/shelves, doors/drawers, hinge/pull choices, internals, back panels, plinths and finish slots; regenerate from parameters. **Done when:** changing width/depth preserves specified panel thickness and valid hardware instead of stretching the mesh. Dependencies: C01/A04.
- [ ] **C05 · P1 · Build the kitchen run workflow.** Straight/L/U/island runs, corner units, fillers/end panels, countertop thickness/edges, backsplash, sink/hob cutouts and appliances. **Done when:** an L-kitchen adapts to a changed wall, reports fit conflicts and yields matching module/product quantities. Dependencies: C02–C04/A03.
- [ ] **C06 · P1 · Build bathroom and wet-area detailing.** Sanitary/appliance placement, shower screens, vanities, niches, fixture heights, access zones, floor/wall tiling zones and optional slopes. **Done when:** a bathroom option has credible fit, dimensions, finishes and elevations. Dependencies: A07/C02–C03/M04.
- [ ] **C07 · P2 · Create reusable assemblies and personal/team collections.** Save a complete furniture grouping, kitchen module or joinery assembly with configurable parts, materials and specification data. **Done when:** inserting and editing an assembly is predictable and its revision does not silently mutate already approved projects. Dependencies: D03/C01/C04.
- [ ] **C08 · P2 · Add fabrication-oriented joinery output.** Panel/cut lists, edging, hardware quantities, grain orientation and exploded/detail views for explicitly supported systems. **Done when:** a sample wardrobe reconciles modeled panel/hardware quantities with a manually checked schedule. Dependencies: C04–C05/O04–O06. Production CNC export needs a separate machine-specific scope.

## M. Materials and surface detailing

**Depends on identifiable surfaces from A04 and material slots from I04.** Coohom's material/part/paving tools are direct references. Physical texture size matters more than another color preset.

- [ ] **M01 · P1 · Select and finish exact surfaces.** Individual wall sides, floor/ceiling regions and component material slots; pick/copy/match/reset finish. **Done when:** adjoining rooms use different paint on a shared partition and changing one surface leaves the other intact.
- [ ] **M02 · P1 · Build a physical PBR material editor.** Base color, normal, roughness, metalness, opacity/transmission and appropriate IOR/clearcoat controls; import texture maps; validate color-space/map roles. **Done when:** saved studio wood, metal, glass, fabric and stone materials reproduce consistently on multiple assets. Dependencies: M01/F07.
- [ ] **M03 · P1 · Add texture size and orientation controls.** Real-world width/height, repeat, rotation, offset, grain direction, linked scales and per-instance overrides. **Done when:** 600 × 1200 mm tiles and timber grain retain physical scale when room/product dimensions change. Dependencies: M01–M02.
- [ ] **M04 · P1 · Add floor/wall paving and finish zones.** Tile/plank dimensions, grout width/color, layout origin/pattern, border/skirting, partial-height wall finishes and waste calculation. **Done when:** tile setting-out and visible cuts match the finish plan and measured quantities. Dependencies: A02/A04/M03.
- [ ] **M05 · P1 · Add profile and detail systems.** Skirting, cornices, wall panels, reveals, fluting, curtain tracks, coves and trims with editable cross-sections and corner returns. **Done when:** profiles follow connected boundaries without obvious gaps and their lengths can be scheduled. Dependencies: A01/A04/M01.
- [ ] **M06 · P1 · Store material specifications.** Supplier/code, sample image, finish, dimensions, coverage, unit/rate, wastage, location and approval status; reference stable material IDs from surfaces. **Done when:** every selected finish can appear in a room-based specification and takeoff. Dependencies: M01/C01.
- [ ] **M07 · P2 · Add a texture/asset quality pipeline.** Resolution variants, physical scale review, seams/repetition check, optimization and material license records. **Done when:** a close-up and a whole-room view of the same surface both pass visual review within the agreed GPU memory budget. Dependencies: F08/M02–M03.

## V. Credible visualization and presentation

**Depends on accurate geometry/materials; this track can progress alongside drafting after F04.** A larger PNG alone does not improve light transport, furniture shape, texture scale, or material response.

- [ ] **V01 · P1 · Establish a visual quality benchmark.** Select permissioned reference views and build matching living/kitchen/bath scenes; review proportions, camera, small details, contact, grain, roughness, glass and exposure. **Done when:** designers approve saved side-by-side comparison sheets and the improvement is repeatable, not dependent on one staged screenshot. Dependencies: F03/C01/M01–M03.
- [ ] **V02 · P1 · Add designer-placeable lights.** Point/spot/area/strip fixtures, lumens/intensity, temperature, beam/falloff, shadows and IES support; link the visible fixture to its light. **Done when:** moving, dimming or hiding a fixture changes the actual illumination and survives reload. Dependencies: F04/C02.
- [ ] **V03 · P1 · Model daylight and named lighting scenes.** Site orientation, sun direction/date/time/location, HDRI rotation/intensity and per-room day/evening scenes; derive window lighting from real openings. **Done when:** changing a window or north direction changes the expected daylight without stale fixed bounce lights. Dependencies: A02/A05/V02.
- [ ] **V04 · P1 · Add architectural camera controls.** Lens/FOV, eye height, two-point perspective/vertical correction, aspect ratio/safe frame, clipping/section view, reusable shots and controlled exposure/white balance. **Done when:** saved interior/elevation shots reproduce across devices and export sizes. Dependencies: F04/V01.
- [ ] **V05 · P1 · Implement and validate a final-render path.** Benchmark progressive local path tracing versus a worker/service; define indirect lighting, reflection/refraction, emissive lights, noise/convergence and memory targets. Add render progress/cancel and a fast-preview fallback. **Done when:** benchmark interiors show approved contact/indirect light/material response with recorded render settings and time. Dependencies: F08/M02/V01–V04. Choose the implementation through the benchmark rather than assuming a cloud provider.
- [ ] **V06 · P1 · Add render jobs and a revision-linked gallery.** Saved shot/lighting/output presets, batch jobs, safe asset-ready checks, history, retries and image metadata. **Done when:** the same revision reliably generates several named views and a later edit cannot silently change an already issued render. Dependencies: V04–V05/W01.
- [ ] **V07 · P2 · Produce real 360 panoramas and linked tours.** Equirectangular capture, correct camera centre, seam validation, multiple hotspots/views, room navigation and controlled link/embed sharing. **Done when:** a client can look in every direction and navigate the approved project in another browser. Dependencies: V04–V06/W04. Local panorama export can precede hosting.
- [ ] **V08 · P1 · Build editable moodboards and presentation layouts.** Canvas with project images, product cutouts, finish samples, text, sizes/prices, alignment and reusable Studio Mint templates; link selected products/materials. **Done when:** a designer edits and reopens a client board and exports a matching branded PDF/image without rebuilding it externally. Dependencies: C01/M06/W01.
- [ ] **V09 · P3 · Add camera-path video when the studio needs it.** Keyframed camera position/target/lens, duration/easing, collision preview, stable per-frame lighting and export job controls. **Done when:** a short two-room presentation video uses one fixed revision without clipping through walls or changing materials between frames. Dependencies: V04–V06/A08 where level transitions are used. Decide local encoding versus render-service output from measured quality/time results.

## O. Coordinated drawings, specifications, and quantities

**Depends on the same semantic document, associative annotations and revisions.** SmartDraw provides a useful drafting/handoff reference; Coohom and Planner 5D describe professional deliverables. Output must represent the actual supported design model.

- [ ] **O01 · P1 · Create a sheet and named-view model.** Paper size/orientation, model scale, viewports, title blocks, north arrow, scale bar, legend, drawing number, author/date/revision and issue status. **Done when:** several drawings use one consistent Studio Mint template and print at the chosen scale. Dependencies: F04/D05–D06/W01.
- [ ] **O02 · P1 · Produce coordinated plan types.** General arrangement/furniture, dimensioned plan, flooring/finishes, reflected ceiling/lighting and basic power-device layouts with per-view layer settings and cut planes. Include socket/switch symbols, stable device IDs and mounting heights; system connections and consultant coordination follow in O08. **Done when:** a geometry revision updates every affected plan while preserving deliberate annotation placement and device data. Dependencies: A02/A04/C02/D05–D06/M04/V02.
- [ ] **O03 · P1 · Generate interior elevations and sections.** View direction/depth/cut definitions, opening/fixture dimensions, material tags, ceiling heights and joinery details derived from modeled objects. **Done when:** a kitchen wall change updates its plan, elevation and section consistently. Dependencies: A04/A07/D05–D06/C04–C05.
- [ ] **O04 · P1 · Generate linked schedules.** Door/window, furniture/fixtures, room finishes, lighting and cabinet schedules with stable IDs, product variant and revision. **Done when:** modifying one opening/product updates its geometry, tag and schedule entry exactly once. Dependencies: A05/C01/M06/D06.
- [ ] **O05 · P1 · Generate transparent quantity takeoffs.** Net/gross wall areas, explicit opening deductions, floor/ceiling finish areas, trims, modules and fixture counts; distinguish finish coverage, units, cut loss and waste. **Done when:** a benchmark apartment's quantities reconcile with independent manual calculations and explain their formulas. Dependencies: A02/A04/M04–M06/C04.
- [ ] **O06 · P1 · Replace indicative allowances with project estimates.** Editable product/material/labour rates, INR or chosen currency, supplier/date, tax/delivery/wastage, alternate options and exclusions; include imported products with metadata. **Done when:** an estimate identifies measured quantities versus allowances and totals reconcile with exported lines. Dependencies: C01/M06/O04–O05.
- [ ] **O07 · P1 · Export a verified issue package.** Multi-sheet vector PDF plus supported DXF/SVG/CSV, stable fonts/lineweights, selectable output scope and manifest linking design revision, sheets, renders and schedules. **Done when:** A3/A2 test sheets print at 100% with a measured scale bar and a change is reflected across the whole package. Dependencies: O01–O06/V06/W01. Construction issue requires the studio's review/signoff.
- [ ] **O08 · P2 · Coordinate electrical/plumbing/HVAC information.** Standard symbols, mounting heights, fixture IDs, switching/circuit connections and separate system layers; highlight clashes with ceilings/joinery. **Done when:** lighting/power layouts and fixture counts agree with the model and can be reviewed by the relevant consultant. Dependencies: D06/A07/C02/V02/O02. Engineering calculations/code certification require their own defined scope.

## W. Studio projects, options, and client decisions

**Local design work remains usable as these are introduced.** Start revision tracking before rendering issue history or adding collaboration. Client review is a more immediate need than simultaneous editing.

- [ ] **W01 · P1 · Add named options and immutable revisions.** Project phases, option A/B branches, checkpoints, change notes, compare/restore and approved/issued status; source assets/cameras/outputs reference a revision. **Done when:** an approved option can be restored exactly while subsequent edits continue separately. Dependencies: F04–F07.
- [ ] **W02 · P1 · Connect brief and site survey to the design.** Client/site/location, room requirements, measurements, site photos, constraints, budget, scope, decisions and assigned designer. **Done when:** a designer can trace a room requirement or surveyed dimension to the current project rather than a separate downloaded brief. Dependencies: F04/W01.
- [ ] **W03 · P2 · Add secure studio accounts and durable project storage.** Studio/team membership, designer/reviewer/client roles, asset ownership, versioned server persistence, backup/restore and local-to-cloud sync/conflict handling. **Done when:** staff can resume the same authorized project on another device without exposing another client's files. Dependencies: F06–F08/W01. Hosting/auth services need an implementation choice and operating-cost review.
- [ ] **W04 · P2 · Add revision-specific client review.** View-only plan/3D/render/moodboard access; comments pinned to a surface/object/view; attachments, resolved status and revocable links. **Done when:** a client request stays attached to the reviewed revision and cannot alter the editable source. Dependencies: W01/W03.
- [ ] **W05 · P2 · Add option approval and issue history.** Explicit approve/request-changes actions, actor/time/revision, decision notes, superseded status and approved deliverable package. **Done when:** everyone can identify exactly what was approved and which later changes require review. Dependencies: W04/O07.
- [ ] **W06 · P2 · Share approved studio libraries and templates.** Team asset/material ownership, review/publish lifecycle, roles, version pinning and reusable project/sheet/board templates. **Done when:** a library update is available for new work without silently changing an approved project. Dependencies: C07/M06/W03.
- [ ] **W07 · P3 · Add simultaneous editing only after conflict semantics are proven.** Presence, selections, object ownership/transaction merge, reconnect, permission checks and undo across users. **Done when:** two designers can edit connected walls/openings without corrupting rooms or losing either person's work. Dependencies: F05/W01/W03–W06/A03.

## U. Workspace usability and the Studio Mint website

**P1 interaction improvements should be delivered with the relevant tools.** Reference the ease of common tasks rather than copying another service's branding or adding menus without working tools.

- [ ] **U01 · P1 · Design the workspace around the job sequence.** Project/room navigator, with a level selector added alongside A06; Build, Furnish, Surfaces, Lights, Drawings and Present navigation; context-sensitive inspector; clear active tool/selection/units; collapsible panels. **Done when:** a designer knows the active room, tool and editable target and can recover canvas space on a laptop; level context is explicit once multiple levels are supported. Dependencies: A02/D03 for R1; A06 for the R2 level controls. Expose later workspaces when their tools are available.
- [ ] **U02 · P1 · Make plan and 3D views work together.** Split view, consistent selection/highlighting, frame selected, isolate room/level, section/cutaway controls and predictable orbit/pan/zoom/walk modes. **Done when:** selecting a cabinet or doorway identifies the same element in both views without changing its position. Dependencies: A02/D03/V04.
- [ ] **U03 · P1 · Make controls readable and discoverable.** Consistent field units/ranges, keyboard shortcuts, searchable commands, contextual help, visible disabled reasons, clearer contrast and non-overlapping dimension labels. **Done when:** all primary tasks work with keyboard and mouse and errors identify the field/action that needs correction. Dependencies: D01–D06.
- [ ] **U04 · P1 · Build a guided first-project workflow.** Choose measured plan/draw/import/template, calibrate units, create rooms, add openings, furnish, specify finishes, light and export the supported outputs. Include a real demonstration apartment and an accurate empty start. **Done when:** a new designer completes the apartment workflow without needing developer instructions. Dependencies: A01–A05/I01/C01–C03/M01–M03/V02–V04/U01–U03. Extend the guidance to issue packages when O07 is available.
- [ ] **U05 · P1 · Validate responsive/touch and accessible interaction.** Laptop panel states, tablet stylus/touch selection, gesture handling, keyboard focus, reduced motion, readable labels and accessible DOM alternatives for key canvas operations. **Done when:** agreed core tasks pass on desktop/tablet, and mobile client review is usable without clipped critical controls. Dependencies: U01–U03/W04 as applicable.
- [ ] **U06 · P1 · Publish the studio's real identity and work.** Actual case studies with plans/process/completed photos, studio/team story, services/deliverables, geography/contact and owned/permissioned media. Connect each sample to a clearly labeled project/viewer where appropriate. **Done when:** concept images are labeled and published case studies substantiate the service being offered.
- [ ] **U07 · P2 · Complete the enquiry-to-project journey.** Working enquiry submission/consultation scheduling, attachment consent, confirmation/failure states, studio follow-up records and conversion into a brief/project; metadata/SEO, responsive image delivery and performance checks. **Done when:** a test enquiry reaches the authorized studio destination and opens a trackable project record. Dependencies: U06/W02–W03. Configure actual studio contacts before sending real messages.

## X. AI and platform expansion

**These follow a dependable editable model and workflow.** The reference sites' AI/native offerings are separate products/services; they do not appear automatically from adding a button.

- [ ] **X01 · P3 · Add assisted floor-plan recognition.** Detect walls/openings/rooms, infer scale only from reliable references, preview confidence, choose among multiple detected plans/pages, and correct before committing. **Done when:** outputs are editable A01/A02/A05 entities, uncertain features are flagged and manual tracing remains available. Dependencies: A01–A05/I01–I03/F05.
- [ ] **X02 · P3 · Add controlled design/layout assistance.** Generate reviewable options from room geometry, approved products, budget and clearances; show a change preview and apply as one undoable transaction. **Done when:** suggested layouts fit and preserve user-locked elements. Dependencies: C01/D07/W01/F05. Evaluate data handling, provider costs and failure behavior before integration.
- [ ] **X03 · P3 · Add AI image exploration with clear provenance.** Link inspiration/edited images to their source view and design option; keep product/geometry fidelity reviewable. **Done when:** clients can distinguish an exploratory AI image from a render of the actual editable design. Dependencies: V06/W01/W04.
- [ ] **X04 · P3 · Evaluate PWA/native/AR/VR needs using real use cases.** Prioritize installable web/offline review and device capability testing; add mobile scan/AR or headset modes only where useful. **Done when:** a selected use case works with known device and scale limitations. Dependencies: F08/U05/W03. iOS/Android/Windows/macOS/VisionOS are separate delivery commitments.
- [ ] **X05 · P3 · Add ecosystem integrations when required by the studio.** Supplier catalogs/rates, external CAD/BIM exchange, accounting/procurement and cloud storage; preserve stable IDs and import/export audit. **Done when:** one real integration has tested ownership, units, updates, retries and reconciliation. Dependencies: I07–I08/O04–O07/W03 as relevant to the selected integration.

## Implementation sequence and release gates

This is dependency order, not a delivery-date promise. Rendering/material work and studio content can progress alongside geometry once the document contract is stable. Each gate is a demonstrable end-to-end project, not a menu count.

| Release | Scope | Gate to pass |
| --- | --- | --- |
| **R0 — accurate and recoverable foundation** | F01–F08; immediate scale/export defects; migration/transaction architecture. | Existing v2 projects retain all imports, dimensions, materials and cameras; known-size imports remain correct; autosave/recovery and failure rollback pass. |
| **R1 — complete apartment design** | A01–A05; D01–D08; I01/I03–I05; C01–C03; M01–M03; V01–V04; W01; U01–U04 at single-level scope; desktop/tablet portion of U05. | Build a measured irregular two-bedroom apartment with real shared rooms, hosted openings, accurate supplier assets, two-sided finishes and coherent day/night views; revise it without breaking adjacent work. |
| **R2 — studio design and issue workflow** | A06–A07; I02; C04–C06; M04–M06; V05–V06/V08; O01–O07; W02; U01 level controls/U04 issue guidance; U06. | Produce a coordinated project revision containing detailed interiors, plans/elevations/sections, schedules/estimate, approved-quality images and a verified-scale PDF package. |
| **R3 — client delivery and production depth** | A08/A10; D09–D10; I06–I08; C07–C08; M07; V07; O08; W03–W06; remaining U05/U07; ongoing F08. | Client reviews a specific revision, requests changes, approves an option and receives the matching package; access can be revoked and recovery verified. Duplex scope passes its own fixture. |
| **R4 — expanded services** | A09; V09; W07; X01–X05; production rollout of selected native-format integrations evaluated in R3. | Each advertised service passes its own end-to-end acceptance test using real studio files and devices. |

## First implementation batch

Implement these before expanding the feature menu:

1. **F03:** preserve sample projects and measured import/output fixtures.
2. **F01:** correct default model scale and add an explicit import size/unit preview.
3. **F02:** fix opening/units fidelity in existing views and exports.
4. **F04–F05:** introduce the versioned document and shared command/transaction layer.
5. **F06–F07:** autosave/recovery and reusable source assets.
6. **A01:** connected wall nodes, junctions and hosted-object rules.
7. **A02:** detect arbitrary rooms and generate floors/ceilings/areas.
8. **A03–A04:** connected wall grips, correct wall faces and independent finishes.
9. **I01/I03:** measured plan calibration and explicit CAD-reference conversion.
10. **D01–D03/D05:** direct precise editing, snapping, multiselect and real dimensions.
11. **C01–C03/M01–M03/V01–V04:** accurate products, surface scale and controllable light/camera for the benchmark apartment.
12. Run the **R1 acceptance project** and record unresolved issues before starting the full documentation/cloud/AI scope.

## Acceptance projects and evidence

Keep the same saved fixtures as the product grows. Check geometry and data automatically; require a designer to review usability and visual quality.

| Fixture | Must prove |
| --- | --- |
| **Legacy preservation set** | Every existing supported import/project/export workflow survives migrations; embedded source assets/materials/cameras remain recoverable. |
| **Measured two-bedroom apartment** | Nonrectangular exterior, shared partitions, kitchen/bath/balcony, calibrated plan, named rooms, correct net areas, door/window edits, per-face finishes and accurate furniture dimensions. |
| **Parametric L-kitchen and wardrobe** | Panels/joins/hardware stay correct after resizing; openings and appliances fit; model, elevations, schedules and quantities agree. |
| **Duplex** | Level elevations/visibility, stair and void, sections, per-level references and navigation. Required before advertising multilevel design. |
| **Living/kitchen/bath render scenes** | Day/night lighting, texture scale, indirect light, glass/metal/fabric response, camera verticals, output consistency and documented visual approval. |
| **Drawing issue package** | Same-revision plans/elevations/sections/schedules/renders, opening hinge/swing fidelity, verified print scale, legible annotations, quantities reconciled independently. |
| **Recovery and scale test** | Forced reload, cancelled/invalid import, full storage, conflicting tabs, larger scenes, repeated asset switching; no silent loss or cumulative resource leak. |
| **Client review** | View-only access, correct revision, pinned comments, approval trace, revoked access and matching issued package. |

For performance, choose and record representative hardware/browser/device profiles before setting frame-time and memory targets. For geometry, define storage tolerance, snapping tolerance, display rounding and print tolerance separately. A 1 mm snap option by itself does not prove 1 mm model or printed accuracy.

## What completion means for Studio Mint

A designer can take a real measured plan, build the actual rooms, detail the kitchen/bath/joinery, assign specified products and finishes, light and present convincing views, compare options, recover their work, obtain a traceable client decision and issue coordinated documents from the same project revision. That is the target against which this backlog should be implemented and reviewed.
