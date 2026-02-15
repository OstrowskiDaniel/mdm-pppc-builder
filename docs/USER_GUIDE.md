# User Guide

This guide explains how to create or edit macOS PPPC/TCC privacy profiles (`.mobileconfig`).

## Workflow

The app is a wizard with 4 steps:

1. **Upload / Import / Template**
   - **Upload installer** (`.dmg`, `.pkg`, `.zip`) to scan for apps and identifiers.
   - **Import existing mobileconfig** to edit an existing PPPC profile.
   - **Start from template** to build from scratch (use custom identifiers).
2. **Select identifiers**
   - Choose which discovered identifiers should be included.
   - Add **custom identifiers** (bundle ID or path) when needed.
3. **Configure**
   - Configure code requirement and PPPC service permissions per identifier.
   - Toggle **Simple / Advanced** to show the full PPPC service matrix.
4. **Export**
   - Inline preview of the generated configuration profile.
   - If imported, view a side‑by‑side diff of *imported vs current* with highlighted changes.

## Step 1: Upload / Import / Template

### Upload installer
Upload a `.dmg`, `.pkg` or `.zip`. The backend extracts the archive and searches for:
- bundles: `.app`, `.xpc`, `.appex`, `.framework`
- optional standalone Mach‑O binaries inside PKG payloads

### Import existing `.mobileconfig`
You can paste XML or upload content. The app:
- validates it is a configuration profile plist
- detects a PPPC payload (`com.apple.TCC.configuration-profile-policy`)
- preserves the **original imported XML** for viewing
- optionally shows a **formatted copy** for readability

### Start from template
Starts with an empty project and jumps to Step 2.

## Step 2: Select identifiers

- Toggle **Include** for each discovered identifier.
- Use **Add custom identifier** to add:
  - **Bundle ID**: e.g. `com.vendor.app`
  - **Path**: e.g. `/Applications/MyApp.app`

Custom identifiers appear in Steps 3 and 4.

## Step 3: Configure

### Service matrix: Simple vs Advanced
- **Simple** shows the commonly used services.
- **Advanced** shows the full service matrix defined in `backend/app/pppc_meta.py`.

### CodeRequirement
For scanned apps the UI offers strict/standard/minimal requirements.
For custom identifiers you typically paste a requirement string.

### AppleEvents
AppleEvents rules require a receiver definition (target app). Use the receiver editor.

## Step 4: Export

- The app generates one `.mobileconfig` file.
- Inline preview shows the current output.
- If an import was performed, the app can show:
  - **Imported XML** (exact, unmodified)
  - **Current preview XML**
  - **Diff** with additions/removals highlighted
