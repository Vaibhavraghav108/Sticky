# Sticky landing page design

**Site** · `sticky.chinmaysingh.me`  
**Review** · [Responsive mockup](mockup.html) · [Heart preview storyboard](storyboard.md)

## Brand direction

| Direction | Treatment | Fit |
| --- | --- | --- |
| **Annotated notebook · selected** | Warm paper, graphite, yellow marker, one handwritten headline line, and real desktop captures | Carries the ask box and whiteboard’s visual language into the site and gives the Circle preview a clear focal point |
| Desktop workbench | A dark canvas with window chrome and overlay controls | Helps explain the desktop context, but gives too much space to chrome around the lesson |
| Illustrated study guide | Hand-drawn vignettes throughout the page | Gives Sticky more room for expression, but competes with the real UI and the heart lesson |

Write in short, direct sentences. Let Sticky show what he does through the video and screenshots. Keep the web layout typeset and use Patrick Hand for the hero’s second line, the preview’s speech bubbles, and diagram titles. Draw the small web mark from the app character’s round head, white face, and spare ink lines. The existing [app icon](../../assets/icon.svg) is a violet S tile. Use it as the favicon and keep the saffron web mark beside the wordmark.

The page uses the current development baseline in the [README](../../README.md), [product design](../../docs/explanation/product-design.md), and [product constraints](../../AGENTS.md#product-constraints). A public visitor’s next step is an email signup for early access. The project repo is private and the desktop app has no packaged release.

## Design tokens

Use Tailwind v4 CSS variables and map the semantic roles to shadcn variables. Default to the visitor’s system color scheme. Keep the supplied screenshots and the video in their captured palette in either theme.

| Role / suggested token | Light | Dark |
| --- | --- | --- |
| Page / `background` | `#FBF8EF` | `#1C201C` |
| Card, Sheet, Dialog / `card`, `popover` | `#FFFDF7` | `#262B25` |
| Tinted neutral / `muted`, `secondary` | `#F2EDE1` | `#2D3028` |
| Main text / `foreground` | `#222620` | `#F8F4E9` |
| Secondary text / `muted-foreground` | `#55584F` | `#C3C7B9` |
| Dividers / `border` | `#D8D3C6` | `#4A5044` |
| Outline control border / `input` | `#787567` | `#8A9384` |
| Primary action / `primary` | `#FFCF47` | `#FFCF47` |
| Primary hover | `#F5BE31` | `#FFDA70` |
| Text on yellow / `primary-foreground` | `#272018` | `#272018` |
| Marker stroke | `#F4BF36` | `#FFCF47` |
| Focus ring / `ring` | `#245346` | `#FFDF7D` |
| Privacy panel | `#E9EEE4` | `#293830` |
| Preview frame | `#222620` | `#121612` |
| Preview text / quiet text | `#FFFDF7` / `#DEDED4` | `#FFFDF7` / `#DEDED4` |
| Signup panel / border | `#F8E4A1` / `#D9BD68` | `#F8E4A1` / `#D9BD68` |
| Signup text / quiet text | `#272018` / `#514632` | `#272018` / `#514632` |
| Signup input / border | `#FFFAF0` / `#79705A` | `#FFFAF0` / `#79705A` |

Use `#FFDF7D` for focus inside the dark preview and `#245346` inside the light signup panel in either theme. Use `#D8D9D6` and `#E8E9E6` behind the Circle and Whiteboard screenshots. Keep form errors as visible text and an icon if needed, with a border change as a secondary signal.

**Fonts** · [Inter](https://fonts.google.com/specimen/Inter) variable 400–750 and [Patrick Hand](https://fonts.google.com/specimen/Patrick+Hand) 400. Self-host the Latin WOFF2 fonts with Fontsource or Google Fonts assets and use `font-display: swap`. Fall back to system UI for Inter and Comic Sans MS or a cursive face for Patrick Hand. Use rem units and a 16 px root equivalent.

| Text | Size / line height | Face and weight |
| --- | --- | --- |
| Hero | 49–80 px / 1.02 | Inter 720, tracking −0.045 em |
| Hero handwritten line | 1.06× hero size / 0.94 | Patrick Hand 400, tracking −0.025 em |
| Section title | 32–50 px / 1.11 | Inter 720, tracking −0.045 em |
| Card title | 20–23 px / 1.11 | Inter 720 |
| Lead | 16–19 px / 1.65 | Inter 400 |
| Body | 16 px / 1.65 | Inter 400 |
| Labels and buttons | 14 px / 1.3–1.45 | Inter 650 |
| Media caption | 13–14 px / 1.4 | Inter 400 or 650 for titles |
| Development badge | 12 px / 1.65 | Inter 650 |

**Spacing** · Base grid 4 px. Common gaps are 8, 12, 16, 20, 24, 32, 40, 48, 56, 72, 84, and 88 px. Use 1 px rules between sections.  
**Radius** · 10 px buttons and inner media, 12 px icon tiles, 14 px menus, 18 px player frame, 20 px panels and showcase cards, full pill for the status badge.  
**Shadows** · Menus use `0 12px 28px #24251E17` and the hero player uses `0 16px 36px #24251E26`. Dark equivalents are `0 12px 28px #0000003D` and `0 16px 36px #00000059`. Cards are flat with a 1 px border.

## Layout and breakpoints

Cap the container at 1184 px. Use one DOM reading order throughout. Screenshots use their intrinsic aspect ratio within the media area, with reserved space to prevent layout shift. Allow copy to reflow, including the handwritten line if needed at extreme zoom.

| Viewport | Gutters and section spacing | Layout |
| --- | --- | --- |
| **360 px** and up | 24 px gutters, 56 px vertical section padding. Use 20 px gutters below 360 px. | Compact nav with brand, outlined CTA, and Sheet trigger. Stack hero copy above the 16:9 player. Stack steps, screenshots, FAQ, and signup. Form wraps its submit button when needed. |
| **768 px** and up | 32 px gutters, 72 px section padding | Inline nav. Hero remains stacked with a wide preview. Three steps across; two showcase cards across. Use split layouts for the pacing section, privacy, FAQ, and signup. |
| **1024 px** and up | 40 px gutters, 84 px section padding | Split hero 44/56 with a 42 px gap and vertically centered copy. Keep the frame larger than the copy. |
| **1280 px** and up | 48 px minimum gutters, 88 px section padding | Use the 1184 px cap and a 48 px hero gap. Keep hero copy to about 37 characters per line and body blocks near 43–51 characters where space allows. |

## Page and copy

### Navigation

The Sticky wordmark links to the top. The main links are **How it works** → `#how-it-works`, **Explore** → `#explore`, and **FAQ** → `#faq`. The right-aligned outline button reads **Early access** and links to `#early-access`. Below 768 px, put the three section links in a right-side Sheet titled **Menu**. Keep the early-access button in the header. Dismiss the Sheet after a section link is activated and move focus to the destination.

### Hero and preview

- Badge · **In development**
- H1 · **Get unstuck.** / **See it move.** Set the second line in Patrick Hand with a single yellow marker underline.
- Lead · “Sticky is a stickman on your desktop. Ask about text, a PDF, code, or a web page, and watch him act out the explanation.”
- Primary button · **Get early access** → `#early-access`
- Secondary button · **Watch preview** → opens the video Dialog.
- Frame · A charcoal 18 px-radius frame with 10–12 px inset padding. The 16:9 clip opens on the selected heart diagram and Sticky. Below it, a toolbar reads **Circle lesson · 0:42** with inline **Pause preview** / **Play preview** and **Expand preview** controls. The controls stay below the picture at every width.
- Dialog · Title **How the heart works**. **Video** and **Transcript** tabs. The Video tab uses native playback controls and captions when narrated. The Transcript tab includes the speech and descriptions of the visible actions from the [storyboard](storyboard.md).

Use a poster composed from the real capture as specified in the storyboard. Reserve the entire media box before loading. The inline player uses `muted`, `playsInline`, and `loop`. Attempt autoplay with motion allowed when at least half the frame is visible. Pause outside the viewport or while the tab is hidden. Keep manual pauses sticky until the viewer presses Play. Handle blocked autoplay with the still and an enabled Play control.

Expand or Watch opens the Dialog, pauses the inline player, and makes one active player available. Watch starts the full clip at the beginning. Expand may carry over the inline position. Keep the expanded player muted initially and allow volume control when narration is present. Pause on the Transcript tab, preserve position, and restore focus to the originating control when the Dialog closes. Resume inline on close only when it was playing and its visibility and motion conditions still hold. On narrow screens the Dialog uses the viewport width minus 24 px and keeps the title and close control visible.

The mockup substitutes an original illustrated still and a text disclosure for the player. Its **See preview** link moves focus to the frame. The storyboard still is a composition reference for capture, including the image crop and speech bubble placement.

### How it works

Heading · **From question to explanation**

| Step | Copy |
| --- | --- |
| **Ask Sticky** | Tap the stickman to open the ask box and type your question. |
| **Point to a part** | Use selected text, attach a file, or choose Circle and draw around the bit you’re stuck on. |
| **Watch it play out** | Get a short answer beside Sticky or turn on the Whiteboard for an animated lesson. |

Use an ordered list and a small outline icon for each action. Keep the borders between rows on mobile and remove them in the three-column layout.

### Circle and Whiteboard

Heading · **On the page or on the board**

| Card | Copy | Media |
| --- | --- | --- |
| **Circle it** | Draw around the part you want help with. Sticky can mark it up with numbered steps, arrows, moving flows, and pulses right on the page. | [circle.png](../../docs/images/circle.png), 1700 × 800. Preserve the dim overlay, reading context, and speech bubble. Alt “Sticky circles a DNS definition in orange and explains it in a speech bubble over the dimmed page.” |
| **Open the Whiteboard** | Switch on the Whiteboard for a paper canvas with labeled objects and motion. Move or resize it to keep your reading in view. | [whiteboard.png](../../docs/images/whiteboard.png), 1600 × 1100. Preserve the controls and complete paper board. Alt “Sticky’s paper whiteboard shows a browser sending a request to a DNS directory and getting a website address.” |

Use matching 16:10 media areas with `object-fit: contain`. Both cards are visible together on desktop and stacked on mobile. The [capture notes](../../docs/images/README.md) document the renderer fixtures used for these screenshots.

### Lesson controls and learning levels

Heading · **Set the pace**

| Feature | Copy |
| --- | --- |
| **Pause and ask again** | Pause, change speed, or replay a lesson. Tap Sticky mid-lesson to ask a follow-up. |
| **Choose how much detail** | Pick Brief for the essentials or Detailed for a longer explanation. |
| **Set your level by subject** | You can be new to networking and comfortable with programming. Set a learning level for each field. |

Use separated rows and [ask.png](../../docs/images/ask.png), 860 × 940, on a soft paper mat. Alt “Sticky’s ask box with a typed DNS question, attached selected text, and File and Circle actions.” The screenshot follows the explanation in document order. Place it to the left on wider screens. Limit the capture to 320 px wide to keep the two-column layout balanced.

### Privacy and local voice

Heading · **Runs on your machine**  
Lead · “Sticky runs on your desktop. AI requests go to the provider you choose through your installed Claude Code or Codex CLI.”

| Detail | Copy |
| --- | --- |
| **Circle sends a crop** | Only the selected image region is sent to your provider. Any full-screen capture used to make that crop stays on your machine. |
| **Voice is optional and local** | Voice is off by default. If you enable it, speech runs on your machine after its model downloads. |

Use one sage panel with 22–56 px padding. Stack its columns on phones. Put the provider sentence immediately below the heading.

### FAQ

Heading · **Questions about Sticky**. Open the first item by default. Allow each accordion item to be opened and closed independently.

| Question | Answer |
| --- | --- |
| Can I download Sticky? | Sticky is still in development. There’s no packaged release yet. |
| Do I need an AI account? | To generate lessons, you need a working, signed-in installation of Claude Code or Codex CLI. Choose which one Sticky uses in Settings. |
| Can I use Sticky with a PDF or a web page? | Yes. You can attach a PDF, supply selected or copied text, or use Circle over something visible on your screen. Sticky also has a built-in PDF reader for reading and asking questions together. |
| Does Sticky work offline? | New explanations use your chosen AI provider. Optional voice runs locally after its model download, and you can replay saved desktop lessons without a new generation request. |
| Which systems can I use it on? | Sticky’s development setup is documented and platform testing is still in progress. Linux launch uses XWayland. On macOS, reading selected text may require Accessibility permission, and Circle requires Screen Recording permission. |

### Early access

Use a light yellow panel with a single email field. Copy with a working signup service:

- Heading · **Get early access**
- Body · “Get an email when early access opens.”
- Label · **Email address**
- Placeholder · `you@example.com`
- Button · **Notify me**
- Help · “We’ll use your email for Sticky early access updates.”
- Submitting · **Signing up…**
- Invalid email · “Enter a valid email address.”
- Service failure · “We couldn’t add your email. Please try again.”
- Confirmed success · “You’re on the early access list.”

Activate the form once the owner provides the signup destination and any required privacy link. Keep the typed address on failure and announce the result. If signup is unavailable at launch, show **Early access** and “Signups will open here.” in the panel and use **Early access** for the hero link until signup opens. The static mockup shows the proposed form with disabled controls and labels its state.

### Footer

Sticky wordmark linking to the top, followed by **How it works**, **FAQ**, and **Early access**, pointing to the same sections as the header. Include an owner-supplied privacy link beside the signup help if needed by the selected signup service.

## Component handoff

| Custom React component and props | Composition and behavior |
| --- | --- |
| `StickyMark({ size })` and `BrandLink({ href })` | Small original line mark plus visible wordmark. Decorative logo art is hidden from assistive technology. |
| `SiteHeader({ links, action })` | Button with outline variant and `asChild` for the anchor. Sheet with heading, close button and section links at mobile widths. |
| `Hero({ heading, lead, action, media })` | Badge for **In development**. Button variants for the anchor and Dialog trigger. |
| `PreviewPlayer({ title, label, durationSeconds, poster, sources, captions, transcript })` | Figure, native video, two Button icon controls, Tooltip on each control, controlled Dialog and Tabs for Video and Transcript. Use lucide `Play`, `Pause`, and `Maximize2`. Tooltips supplement explicit accessible names. |
| `StepList({ steps })` | Ordered list of `{ title, body, icon }` with lucide `MessageSquare`, `ScanText`, and `Clapperboard`. |
| `ScreenshotCard({ title, body, image })` | Card with `image: { src, alt, width, height }`. Both cards use the same frame sizing. |
| `DetailList({ items })` | Reusable title/body rows for pacing and privacy. Use Separator for rules and Card for the privacy panel. |
| `FaqSection({ items, defaultOpen })` | Accordion with `type="multiple"`. Item data is `{ id, question, answer }`. Use lucide `Plus` and `Minus` for disclosure state. |
| `EarlyAccessPanel({ availability, onSubmit, privacyHref })` | Card, label and email input, Button, and inline result region. The submit callback resolves to confirmed success or a recoverable error. |
| `SiteFooter({ links })` | BrandLink, footer nav and Separator. |

Define shared anchor IDs and copy in page data so desktop and mobile nav stay consistent. Build the sections with Vite, React, TypeScript, Tailwind v4, shadcn/ui, Motion, and lucide. The HTML file serves as a visual reference.

## Motion and accessibility

- Keep the page readable before any animation runs. Use Motion for Sheet and Dialog entrances, roughly 180–220 ms with a small opacity or 6–12 px translation. Use 120–160 ms color transitions for controls. Keep headings, screenshots, and cards still on scroll.
- Respect `prefers-reduced-motion` at runtime. Show the video poster by default for those visitors. Enable deliberate playback, pause, and transcript access. Remove slide transitions and smooth scrolling. Provide Pause for the looping inline preview at every width.
- Use semantic landmarks, one H1, meaningful heading order, and a visible-on-focus skip link. Give interactive controls at least 44 × 44 px hit areas. Keep a visible 3 px focus outline, with ring contrast against the adjacent surface.
- Use actual buttons for playback and disclosure. Support Enter, Space, and keyboard focus on the media controls. Dialog and Sheet trap and restore focus. Escape closes the current overlay. Use manual keyboard activation for Video and Transcript tabs so moving focus alone leaves playback unchanged.
- Check WCAG AA text contrast and distinguish active states with labels or icon changes as well as color. In the heart lesson, use numbers, part names, direction arrows, and two oxygen-state labels. Offer a transcript that conveys order, valves, and pulses in text.
- Reserve image and video dimensions. Keep screenshot copy as accessible HTML outside the images. Mobile users can expand the clip for a larger diagram and read the transcript at any text size. Ensure the page reflows to 320 CSS px and remains usable at 200% zoom.
- Give the email input a visible label and `autocomplete="email"`. Associate help and errors with `aria-describedby`. Announce submission results in a live region and set `aria-invalid` for validation errors.

## SEO and sharing

| Field | Value |
| --- | --- |
| Title and `og:title` | Sticky — See what you’re reading in motion |
| Description and `og:description` | Sticky is a desktop stickman that acts out explanations of text, PDFs, code, and whatever you circle on your screen. |
| Canonical and `og:url` | `https://sticky.chinmaysingh.me/` |
| `og:type` / `og:site_name` | `website` / `Sticky` |
| `og:image` / image dimensions | Proposed `https://sticky.chinmaysingh.me/og/sticky-preview.png` / 1200 × 630 |
| `og:image:alt` | Sticky points to a circled heart diagram with numbered blood-flow arrows. |
| X card | `summary_large_image` with matching title, description, image, and image alt |
| Favicon | Publish the existing app icon from [assets/icon.svg](../../assets/icon.svg). |

Generate the OG asset from the final poster. Place Sticky’s name and headline on the paper field and use a clear heart detail that survives thumbnail cropping. Publish metadata in the initial HTML so link scrapers can read it. Production media and signup integration are handoff dependencies.
