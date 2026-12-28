# Design system

Follow the authenticated Lekha web app, including its typography, spacing, hierarchy, and component behavior. The library uses Eastern College of Engineering branding and a blue palette. In a workspace with Lekha checked out, consult `cloud-masters/lekha-app/.cursor/rules/modern-ui-ux.mdc`, `client/src/styles/global.css`, `client/src/components/ui.tsx`, `client/src/layout/AppShell.tsx`, and the login and dashboard pages. These are design references. The guidelines below travel with this repository.

## Foundations

- Use Plus Jakarta Sans for headings and DM Sans for interface and body text. Keep the 16 px base, 1.5 body line height, compact bold headings, and tabular numerals for counts and currency.
- Keep Lekha’s light canvas, white surfaces, understated dividers, soft shadows, and 4 px spacing rhythm. Use the existing corner scale of 8, 12, 16, 20 px and pill radii. Keep the 272 px desktop sidebar and 64 px top bar as layout baselines.
- Define shared CSS tokens. Map green-tinted accents, canvas, ink, borders, focus rings, and shadows to comparable cool tones. Keep white surfaces and Lekha’s danger, warning, and information semantics. Components consume tokens for all states, including charts and selection.
- Use this initial blue scale from 50 to 900 in order: `#eff6ff`, `#dbeafe`, `#bfdbfe`, `#93c5fd`, `#60a5fa`, `#3b82f6`, `#2563eb`, `#1d4ed8`, `#1e40af`, `#1e3a8a`. Use brand-600 with white for the primary button, 700 for hover, and 800 for pressed. Verify text, focus and control contrast on the final backgrounds. Give each status a text label, including success where the original component uses the brand tint.

## Layout and components

- Keep the Lekha app shell with role-appropriate sidebar navigation, active states, a compact top bar, and an account control. Collapse the sidebar into a keyboard-accessible drawer on narrower screens. Keep the sign-in form focused on account access and use Lekha’s responsive auth layout. Signed-out users go directly to sign-in.
- Use page headers, one visually dominant action per view, quiet secondary actions, and shared buttons, cards, fields, search, filters, badges, segmented controls, menus, dialogs, and toasts. Use a side sheet for focused create and edit flows and a confirmation dialog for destructive actions. Preserve focus on open and close and support keyboard dismissal.
- Use aligned desktop tables and purpose-built mobile lists. Keep search and filtering near results, preserve context on return, and provide accessible row actions. Keep touch targets at least 44 px on touch layouts. Convey field errors and asynchronous results with text and accessible announcements.
- Show meaningful loading, empty, no-match, permission, and network states. Put recovery actions near the failure, retain valid input on retry, and honor reduced-motion and large-text preferences.
- Use Lekha-style summary tiles and white panels for analytics. Give charts labeled axes, legends or direct labels, and a tabular equivalent. Keep filters and export controls consistent with other screens.
- Use a single prominent Scan barcode action in catalog intake, with a visible manual ISBN entry option. Put the scanned value and editable metadata in the review step. Show actionable messages for denied camera permission, unreadable codes, and missing metadata.
