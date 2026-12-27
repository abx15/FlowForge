# Workflow editor validation and keyboard controls

The editor runs a lightweight client-side graph validation pass before allowing draft saves or publication. It checks supported node types, required node configuration, trigger presence, connection endpoints, self-links, cycles, and reachability from a Manual Trigger. The API remains authoritative and validates the submitted graph independently.

Keyboard controls:
- `Ctrl+S` / `Cmd+S`: save the current valid draft.
- `Escape`: clear the selected node.
- Navigating away while the canvas has unsaved changes triggers the browser's native leave-page confirmation.

Validation errors are shown in the editor before the request is sent. The editor does not silently discard invalid or unsaved graph changes.
