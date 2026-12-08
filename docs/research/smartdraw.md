# SmartDraw reference audit

Reviewed: 8 December 2026. Scope: public official product pages and the linked floor-plan scaling tutorial, read through HTTP. No signed-in editor, paid features, export behavior, or collaboration session was tested. These are documented workflows, not verified performance or an assertion that Studio Mint needs every SmartDraw product.

## What is useful for Studio Mint

SmartDraw is the strongest of these references for precise 2D planning, annotation, and handoff. Its relevance is different from a photorealistic rendering platform. The useful model is a plan that is easy to modify accurately and produces a clear document for another person.

| Evidence | Documented workflow | Studio Mint implication |
| --- | --- | --- |
| [S1: Interior design](https://www.smartdraw.com/floor-plan/interior-design-software.htm) | Arrange/align furniture and fixtures, use large symbol libraries, export PDF/PNG/SVG, share links, receive comments, integrate storage. | Our 14 furniture types and PNG board do not complete an interior studio's specification and review workflow. |
| [S2: Scaled drawing](https://www.smartdraw.com/floor-plan/easy-scaled-drawings.htm) | Snap rooms together; join walls; add corners/alcoves; enter wall lengths and angles directly; show opening offsets and object distance guides. | Numeric wall dimensions already exist here. Missing work is connected geometry, direct manipulation, inline dimension editing, and distance feedback while placing objects. |
| [S3: Import and scale](https://www.smartdraw.com/floor-plan/import-and-scale.htm) | Import an existing image/PDF, set a reliable physical scale, and draw above it. | Retain manual tracing as a first-class workflow. Improve calibration before adding AI recognition. |
| [S4: Scaling tutorial](https://support.smartdraw.com/import-an-existing-floor-plan-or-blueprint-and-scale-it) | Put an image/PDF on a background layer, draw a temporary reference line over a known length, type the true dimension, and apply scale. | Build two-point calibration with units and independent check measurements. A global scale slider requires unnecessary calculation. |
| [S5: Custom libraries](https://www.smartdraw.com/floor-plan/custom-shapes-libraries.htm) | Draw custom straight/curved symbols or import real product imagery; attach data; save to reusable team libraries. Organization-wide sharing is described for Enterprise. | Build Studio Mint's approved reusable assets with accurate dimensions, 2D symbols, finishes, supplier references, and rights records. |
| [S6: Data and manifests](https://www.smartdraw.com/floor-plan/data-enabled.htm) | Attach product/model/SKU/vendor/cost fields; map spreadsheet data to shapes; choose what appears in a quantity manifest. | Upgrade indicative CSV furniture allowances into editable, room-scoped specifications and quantity schedules. |
| [S7: CAD drawing](https://www.smartdraw.com/cad/cad-drawing.htm) | Wall-attached openings, distance guides, custom print scales, callouts, door/window numbers, revision references, system layers, and scale-independent annotations. | Provide annotation entities and drawing sheets generated from the same design model. A command bar and wall-outline DXF alone are only a subset of CAD work. |
| [S8: Electrical planning](https://www.smartdraw.com/electrical-plan/electrical-planning.htm) | Separate lighting/power/HVAC layers, outlet and switch symbols, switch-to-light connections, circuit groupings, fixture counts, and professional PDFs. | A decorative 3D lamp is not an electrical plan. Add coordinated lighting/RCP and power drawings after architectural topology works. |
| [S9: Collaboration](https://www.smartdraw.com/enterprise/collaboration.htm) | Real-time cursors, comments, shared folders, and permission-aware external storage. | Start with versioned view-only client reviews and anchored comments, then build simultaneous editing if needed. |
| [S10: Measurement notation](https://www.smartdraw.com/floor-plan/floor-plan-notation/) | Text measurements describe outlines, wall turns, openings, angled walls, and several rooms; import validates the script. | Our existing CAD commands can grow into a validated measurement workflow after the room/connection model exists. Do not imitate its internal geometry assumptions without testing them. |

## Concrete missing interactions

1. Select an actual room and change its boundary without losing adjoining rooms or openings.
2. Drag a wall corner or edge with a visible proposed dimension, snapping target, and cancel/confirm control.
3. Type a distance between an object and a wall, instead of calculating world coordinates.
4. Stretch an alcove, trim or extend a partition, and maintain clean L/T/X junctions.
5. Place a door by hovering over a wall; see offsets on both sides, flip the hinge/swing, and preserve it after a connected edit.
6. Calibrate a plan from two known points; verify against a second length; lock the underlay.
7. Keep furniture, demolition/new work, lighting, power, dimensions, and notes in separately printable layers. Current object visibility controls are not this layer model.
8. Create room tags, associative dimension chains, opening IDs, callouts, and revision marks that remain readable at print scale.
9. Choose page size/scale and generate a multi-sheet vector PDF with a title block and revision date.
10. Generate a manifest with selected scope and actual product metadata; preserve each line's relationship to the modeled object.

## Boundaries and cautions for the backlog

- Do not cite these pages as evidence of a native DWG round trip or of a photorealistic 3D engine. The CAD page explicitly describes existing drawing import as image/PDF references.
- Do not adopt advertised precision as evidence of construction suitability. Our own geometry, exported units, dimensions, and documents need explicit acceptance tests.
- Electrical/plumbing/HVAC symbols and clearance checks are design coordination aids. Regional code compliance requires a separate scope and qualified review.
- Text floor-plan notation contains some inconsistent unit wording. Use it as a workflow reference, then define and test Studio Mint's own unambiguous unit grammar.

## Recommended dependency order

Physical import scale and calibration -> connected wall/room geometry -> precise placement and annotations -> reusable products/data -> drawing sheets and schedules -> versioned reviews -> simultaneous collaboration.
