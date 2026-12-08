# Studio Mint

A compact architectural public website and a separate authenticated design service for the Studio Mint team. Built with Vite, Three.js, Lucide, PDF.js, plain JavaScript and Node.js.

The [implementation todo](TODO.md) compares the current workspace with researched Planner 5D, Coohom and SmartDraw workflows, and defines priorities, dependencies and acceptance criteria for the full studio product.

## Current React website and GitHub Pages

The current website and browser-local design studio live in `web/`. The root
Vite app and Node workspace documented below are the earlier implementation.

```sh
cd web
npm ci
npm run dev
npm test
```

`.github/workflows/deploy-pages.yml` builds `web/` and publishes it to GitHub
Pages whenever `main` is pushed. Set Pages **Source** to **GitHub Actions** in
the repository settings. The workflow derives the repository subpath from
GitHub, so routing and local assets also work on project Pages sites.

Set repository Actions variables `VITE_STUDIO_PHONE` and
`VITE_STUDIO_WHATSAPP` for the public contact links. For local development,
copy `web/.env.example` to `web/.env` and update it. Local environment files,
accounts, sessions, saved team projects and generated files are excluded from Git.

The Pages build sets `VITE_STATIC_HOST=true`: the public website, local saved
designs, 3D editor, manual plan tracing, imports and downloads run in the
browser. Contact forms download a brief to share through the contact links.
Team authentication/shared projects, server analytics, enquiry submission and
automatic wall detection require the Python API in `backend/` and are
unavailable on GitHub Pages. The Pages build makes no API requests.

To preview the same static build locally:

```sh
cd web
# PowerShell
$env:VITE_STATIC_HOST = 'true'
npm run build -- --base /studiomint/
npm run preview
```

## Earlier public and Node workspace services

Requires Node.js 22.12 or newer (Node.js 24 is used here).

```sh
npm install
npm run dev
```

The compact public site runs at **http://localhost:5173/**. In a second terminal:

```sh
npm run start:workspace
```

The private team service runs at **http://127.0.0.1:5174/**. On first visit, create the studio administrator account; there is no default password. Invite designers from **Team & access**. Each designer creates their own password through a single-use invitation. Invitations are copied manually; this app does not email them.

## Public website

- Four viewport scenes: Home, Our work, The studio, and Let's talk. Direct tabs, keyboard arrows, a single wheel gesture, or a horizontal swipe change scenes with masked/depth/staggered arrivals. The document is not a long smooth-scrolling page.
- The existing editorial quotes are preserved verbatim. Supporting copy is shortened, the FAQ is removed, and additional thoughts/services are available on demand.
- One lightweight live 3D study changes camera with the selected scene. The work scene includes a same-camera before/after concept comparison. Photography and comparisons are clearly labeled as concept/reference work.
- Design editing, model/plan upload, catalog tools and project dashboards are absent from the public experience. A small footer link is the only team entry.
- The brief form produces a local download; it does not send an enquiry. Replace concept/reference work with the studio's owned case studies before publication.
- Mobile uses direct scene tabs and panel-level overflow where needed. Reduced-motion preferences use static transitions. A photograph fallback keeps the site usable without WebGL.

## Independent internal service

- Separate application entry at `apps/workspace/index.html`, build config `vite.workspace.config.js`, and output `dist-workspace`. The public build outputs `dist` and fails if editor/internal modules enter its bundle.
- The Node service authenticates internal HTML, design assets and APIs. It supports first-admin setup, admin/designer roles, invitation-only membership, persistent sessions, sign-out and member disabling.
- Designers share team projects through the service. Saves include complete model/plan source assets; explicit revisions prevent a stale editor from overwriting a teammate's newer save. Session expiry/conflicts keep the open design available for portable backup.
- Private data lives in ignored `.studio-data/workspace`, outside both static builds. The local service binds to loopback. Team deployment uses a dedicated HTTPS origin and a persistent volume; see the [service guide](services/workspace/README.md) and [independent deployment artifacts](deploy/README.md).
- Existing browser-local projects remain on their original origin. Open **http://localhost:5173/?recover=1** using the same hostname/browser used previously, download their `.mint.json` files, then import those files into the team workspace. IndexedDB cannot be silently transferred between separate origins.

```sh
npm run build:public       # public site only -> dist
npm run build:workspace    # internal frontend only -> dist-workspace
npm run build              # both independent builds
npm run workspace          # serve an existing internal build
```

Set `VITE_WORKSPACE_URL` for the public site's team link and `VITE_PUBLIC_SITE_URL` for the internal app's public/recovery links when using real separate hosts. The private service additionally requires `STUDIO_WORKSPACE_URL` and HTTPS in production. Prepared Dockerfiles are provided; nothing has been remotely deployed.

## Advanced design workspace

### Plan a room

- Start with one of four furnished room presets or an empty architectural shell.
- Set room width, depth, and ceiling height in metres, feet, or millimetres, with floor area calculated automatically.
- Use architectural measurements, a floor grid, grid snapping, perspective, top, front, fit-to-view, and wireframe tools.
- Import a floor plan, align it using scale, rotation, position, and opacity, then trace actual 3D wall segments. Click a start point and endpoint; right-click to finish a continuous trace.

Floor plans remain visual references until manually traced. The app does not automatically reconstruct a building from a drawing. This is a concept planning tool; verify dimensions and technical drawings with a qualified designer before construction.

### Draft precise architecture

- Use the dedicated **2D Plan** mode with a true orthographic camera, an adaptive grid, endpoint snapping, configurable snap spacing down to 1 mm, and orthogonal drawing.
- Create walls by exact start/end coordinates. Edit length, height, and thickness numerically. Structural walls include skirting and ceiling cornices.
- Cut real door and window openings into shell walls or custom walls. Edit offset, width, height, sill, hinge side, and door angle. Doors have frames, panels, handles, hinges, and plan swing arcs; windows have glazing, mullions, and sills.
- Edit selected object width, depth, height, XYZ position, and elevation independently. Local dimensions remain stable when an object rotates.
- Type commands such as `WALL 0,0 4.125,0`, `RECT 0,0 5,4`, `MOVE 1.2,0.75`, `ROTATE 37.5`, `DIM 1.8,.7,.75`, `DOOR .9,2.1,.5`, `UNDO`, and `FIT`. Lengths use the selected display unit; angles use degrees.
- Import ASCII DXF drawings up to 25 MB, choosing units and wall layers before importing. LINE, LWPOLYLINE, classic polylines, bulged curves, ARC, CIRCLE, and nested block references are supported. Imported drawings retain physical scale and are centered in the workspace. Curves become short wall segments.
- Export layered AutoCAD-compatible ASCII DXF and vector floor plans with a physical **1:50** SVG print scale. Native binary DWG files are not supported.

### Explore realistic interiors

- Start at human eye height, switch to an architectural overview, or use **Walkthrough** mode. Drag to look; W/A/S/D or arrows move, with room/wall/door collision checks.
- Set camera field of view and eye height, save camera bookmarks, and restore exact views with the project.
- Furniture uses realistic proportions, detailed cushion seams, piping, draped fabric, joinery, handles, books, ceramics, and curved foliage. The armchair uses a local CC0 scanned model.
- Oak, fabric, plaster, and marble use local measured color, normal, and roughness maps. HDR environment lighting, window illumination, sunlight, tone mapping, ambient occlusion, and FXAA produce the real-time interior view.
- Choose Draft, Balanced, or Ultra quality; use realistic materials, a design preview, or a clay study. Adjust exposure and export render views at 1920, 3000, or 4096 pixels wide.

Rendering is performed locally with WebGL. This implementation does not provide cloud AI image generation, automatic AI floor-plan recognition, real-time cloud collaboration, or native mobile/desktop apps.

### Furnish and customize

- Search and filter 14 furniture types: sofas, lounge chairs, coffee tables, plants, beds, dining tables, dining chairs, desks, shelving, lamps, rugs, stools, cabinets, and benches.
- Furniture thumbnails are rendered from the actual 3D catalog geometry. To regenerate them with the development server running, use `npm run catalog`.
- Select objects in the scene or layer list. Rename, hide, lock, duplicate, delete, position, rotate, scale, and customize them independently.
- Move and rotate pieces directly in the scene, or use numeric controls for precision.
- Explore nine surface finishes, coordinated palettes, and custom colors. Apply a finish to the room shell, an individual shell wall, upholstery, an imported model, or just one selected object.
- Switch between daylight, golden hour, and evening lighting, with brightness control.
- Undo and redo design changes. Model/plan import and full project load start a fresh history.

### Import

- Models: `.glb`, self-contained `.gltf` with embedded assets, and `.obj` geometry.
- Plans: `.png`, `.jpg`, `.jpeg`, `.webp`, and the first page of `.pdf` files.
- Editable projects: Studio Mint version 2 `.mint.json` files.

Models and plans have a 50 MB per-file limit. Project files have a 120 MB limit. Large floor plans are downsampled to a maximum dimension of 4096 pixels. Compressed Draco/Meshopt glTF and OBJ `.mtl` sidecars are not supported. The workspace supports up to 250 scene objects and retains up to 70 undo states. WebGL is required.

### Save and export

- **Save project:** stores the complete scene and imported source assets in the authenticated team service. Reopen shared designs from Team projects. Revision checks protect newer team saves. Portable files remain compatible with version 2.
- **Team projects:** view thumbnails, reopen, search, rename, duplicate and delete shared projects. Changes require an authenticated team session.
- **Editable project:** download a self-contained `.mint.json` file for backup or transfer to another device.
- **Room image:** export the current view as a PNG at twice the viewport resolution.
- **Design presentation:** export a 2400 × 1700 PNG board with the actual room view, dimensions, material mood, and furniture direction.
- **Furniture schedule:** export quantities, dimensions, and indicative furniture allowances as CSV.

Planning allowances are illustrative INR values for catalog furniture, including hidden pieces. They exclude imported models, walls, construction, installation, delivery, and taxes. They are not supplier quotations. Objects with different sizes appear as separate schedule entries.

Team projects and source assets are stored on the private service when saved. Portable downloads provide independent backups. Browser-local storage remains supported by the isolated engine QA harness and the previous-project recovery tool. All designers currently share the same team project collection; per-project ACLs, enterprise SSO/MFA and distributed multi-writer storage are separate future integrations.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| Save project | Ctrl/Cmd S |
| Undo | Ctrl/Cmd Z |
| Redo | Ctrl/Cmd Shift Z |
| Duplicate selected object | Ctrl/Cmd D |
| Delete selected object | Delete |
| Select / Move / Rotate | V / G / R |
| Deselect / close a dialog or workspace | Esc |

## Validation

```sh
npm test                  # service/repository checks, internal build, public + private browser flows
npm run test:service      # authentication, permissions, project revisions, persistence, repository adapter
npm run test:browser      # isolated temporary team accounts/projects; never real team data
npm run test:engine       # existing geometry/CAD/local-storage/editor regression suite on a loopback QA harness
npm run test:all          # release checks plus the complete engine suite
```

The browser runner owns and closes its test services in-process and removes its temporary account/project data. It reuses the running public development server or starts one, and runs WebGL checks serially using installed Edge/Chrome or Playwright Chromium. Source-level engine tests use a separate loopback-only QA server; that harness is excluded from both production builds. The previous long-page public assertions are superseded by the new public scene tests.

## Source map

| File | Responsibility |
| --- | --- |
| `src/main.js`, `src/public-site.js` | Compact public scenes, preserved quotes, portfolio, comparison, local brief |
| `src/internal/main.js` | Authenticated team dashboard, projects and invitations |
| `src/internal/project-repository.js` | Shared project API adapter with explicit revision checks |
| `services/workspace/*` | Session/role enforcement, private static delivery and durable team data |
| `src/home-scene.js` | Public-site 3D room, camera progression and matched comparison rendering |
| `src/editor.js` | Workspace, inspector, dashboards, imports, exports |
| `src/scene.js` | Three.js geometry, planning tools, rendering, history, scene serialization |
| `src/architecture.js` | Physical walls, openings, joinery, snapping, and collision |
| `src/realism.js` | PBR materials, HDR lighting, ambient occlusion, quality, and anti-aliasing |
| `src/detailed-furniture.js` | Detailed furniture geometry and scanned chair loading |
| `src/cad.js` | CAD commands, ASCII DXF parsing/export, and scaled SVG drawings |
| `src/catalog.js` | Furniture, materials, templates, furniture schedules |
| `src/projects.js` | Durable local storage and portable project files |
| `src/presentation.js` | Shareable design presentation boards |

Photography: Unsplash reference images. Material maps, HDRI, and scanned chair: Poly Haven CC0 assets; exact authors, source URLs, and alterations are recorded in `public/assets-licenses.json`. Fonts: locally hosted DM Sans, Manrope, and Instrument Serif; complete SIL OFL notices are included under `public/fonts`.
