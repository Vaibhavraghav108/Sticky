// All page copy in one place. Claims follow the Sticky README and docs; keep them in sync.

export const nav = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#for-you', label: 'Who it’s for' },
  { href: '#tokens', label: 'Cost' },
  { href: '#privacy', label: 'Privacy' },
] as const

export const video = {
  title: 'How the heart works, explained by Sticky',
  poster: '/video/sticky-heart-poster.jpg',
  sources: [
    { src: '/video/sticky-heart-720.webm', type: 'video/webm' },
    { src: '/video/sticky-heart-720.mp4', type: 'video/mp4' },
  ],
  hd: '/video/sticky-heart-1080.mp4',
  captions: '/video/sticky-heart.vtt',
  note: 'Recorded from the real app on macOS. The lesson is scripted for this demo; the voice is Sticky’s own, running on the computer.',
}

// Spoken lines and what is on screen, in order (matches tools/capture-heart-video.js in the app repo).
export const transcript: { t: string; say?: string; see: string }[] = [
  { t: '0:00', see: 'A search for “how does the heart work” shows a heart diagram packed with labels.' },
  { t: '0:04', see: 'The cursor draws a circle around the diagram.' },
  { t: '0:09', say: 'This is your heart: two pumps side by side.', see: 'Sticky points at the circled diagram; the heart gets a red pulsing ring.' },
  { t: '0:13', say: 'Every beat moves blood along one path.', see: 'Label: beats ~70 times a minute.' },
  { t: '0:17', say: 'Used blood from the body pours into the right atrium.', see: 'Blue arrows glide down the vena cava into the right atrium (1).' },
  { t: '0:22', say: 'The tricuspid valve lets it drop into the right ventricle.', see: 'The right ventricle (2) pulses; arrows cross the valve.' },
  { t: '0:26', say: 'Squeeze! Up the pulmonary artery to the lungs.', see: 'Blue arrows run up the pulmonary artery, labelled “to the lungs”.' },
  { t: '0:30', say: 'So where does the fresh blood go?', see: 'Sticky wonders aloud (thought bubble).' },
  { t: '0:33', say: 'Fresh blood comes back into the left atrium.', see: 'Red arrows flow from the pulmonary veins into the left atrium (3).' },
  { t: '0:38', say: 'The mitral valve opens into the strong left ventricle.', see: 'The left ventricle (4) pulses; arrows cross the mitral valve.' },
  { t: '0:42', say: 'One big squeeze sends it up the aorta to the whole body!', see: 'Red arrows climb the aorta, labelled “to the whole body”.' },
  { t: '0:46', say: 'Two pumps, one beat, all day long.', see: 'Sticky points at the whole heart.' },
  { t: '0:57', see: 'End card: Sticky. Circle anything on your screen. Watch it explained.' },
]

// Each step shows a real frame or clip cut from the heart preview video (site/public/steps/).
export const steps = [
  {
    n: '1',
    title: 'You hit something confusing',
    body: 'Anything on your screen that doesn’t click yet.',
    kinds: ['Diagrams', 'Paragraphs', 'PDFs', 'Code', 'Web pages', 'Charts'],
    media: { poster: '/steps/step-1.jpg', alt: 'A search results page for “how does the heart work” with a heart diagram full of small labels.' },
  },
  {
    n: '2',
    title: 'Point at it',
    body: 'Show him the part you’re stuck on, whichever way is quickest.',
    kinds: ['Circle it', 'Select text', 'Drop a file or link', 'Type a question'],
    media: { poster: '/steps/step-2.jpg', src: '/steps/step-2.mp4', alt: 'The cursor draws an orange circle around the heart diagram.' },
  },
  {
    n: '3',
    title: 'Watch it explained',
    body: 'Short bubbles, and something moving for every sentence.',
    kinds: ['On the page', 'On a whiteboard', 'Out loud', 'Brief or detailed'],
    media: { poster: '/steps/step-3.jpg', src: '/steps/step-3.mp4', alt: 'Sticky labels the heart chambers while arrows flow through the vessels.' },
  },
] as const

// Feature claims: README "Common actions" and shortcuts, docs/explanation/product-design.md.
// Each feature card shows a real capture from the app (site/public/features/, made by
// tools/capture-feature-shots.js + tools/encode-feature-shots.sh in the app repo), so the words stay short.
export const features = [
  { title: 'Circle anything', body: 'Diagrams, charts, screenshots.', media: { poster: '/features/circle.jpg', src: '/features/circle.mp4', alt: 'The cursor draws a circle around a heart diagram on a search page.' } },
  { title: 'Select text, press ⌘⌥E', body: 'No copy-pasting into a chat.', media: { poster: '/features/select.jpg', alt: 'A highlighted sentence about mitochondria, and Sticky’s ask box holding it as “selected text”.' } },
  { title: 'Read PDFs together', body: 'Quotes lit up on the page.', media: { poster: '/features/pdf.jpg', alt: 'Sticky’s PDF reader: highlighted quotes and a margin note on the page, a whiteboard drawing beside it.' } },
  { title: 'Code, line by line', body: 'The key line lit up.', media: { poster: '/features/code.jpg', alt: 'A Python code card with line 2 highlighted, and the stickman saying “Three digits, a dash, then four digits.”' } },
  { title: 'Drop a file or link', body: 'Reports, contracts, papers.', media: { poster: '/features/file.jpg', alt: 'Sticky’s ask box with Q3-board-report.pdf attached, ready to explain.' } },
  { title: 'He talks', body: 'Narrates as he draws.', sound: true, media: { poster: '/features/voice.jpg', src: '/features/voice.mp4', alt: 'Sticky talks through the heart diagram, one short bubble at a time, while arrows flow through it.' } },
  { title: 'Ask “wait, why?”', body: 'Tap him. The lesson pauses.', media: { poster: '/features/followup.jpg', alt: 'A lesson about the blue sky, paused, with a follow-up box reading “wait, why not violet?”' } },
  { title: 'Any language', body: 'Hindi, Spanish, plain English.', media: { poster: '/features/language.jpg', alt: 'A whiteboard lesson on compound interest, written and spoken in Hindi.' } },
] as const

// Who it's for: each uses features described in the README / product design (Circle, PDFs, code cards,
// per-field learning levels, language and style instructions).
export const audiences = [
  { who: 'Students', ask: 'Why does the left ventricle need thicker walls?', on: 'Textbook diagrams, lecture slides, notes' },
  { who: 'Developers', ask: 'What does this regex actually match?', on: 'Code, stack traces, docs' },
  { who: 'Professionals', ask: 'What does this clause mean for us?', on: 'Contracts, reports, dashboards' },
  { who: 'Researchers', ask: 'What’s the main finding of this paper?', on: 'PDFs, figures, tables' },
  { who: 'Parents and teachers', ask: 'Explain photosynthesis like I’m 10.', on: 'Homework, worksheets, kids’ questions' },
  { who: 'Curious minds', ask: 'How does a vaccine actually work?', on: 'Articles, explainers, anything you’re curious about' },
] as const

export const showcase = [
  {
    id: 'circle',
    tab: 'On the page',
    title: 'Circle it',
    body: 'Draw around the part you want explained. Sticky marks it up where it is: numbered steps, arrows, flows gliding along lines, pulsing parts.',
    image: { src: '/img/circle.png', width: 1700, height: 800, alt: 'Sticky circles a DNS definition in orange and explains it in a speech bubble over the dimmed page.' },
    note: 'Nothing new opens. The lesson happens on your page.',
  },
  {
    id: 'board',
    tab: 'Whiteboard',
    title: 'Open the Whiteboard',
    body: 'Switch on the Whiteboard for a paper board with labelled objects that move. Drag it or resize it so your reading stays in view.',
    image: { src: '/img/whiteboard.png', width: 1600, height: 1100, alt: 'Sticky’s paper whiteboard shows a browser asking a DNS directory for a website’s address.' },
    note: 'Pause, change speed, replay or stop from the lesson controls.',
  },
  {
    id: 'ask',
    tab: 'Ask box',
    title: 'Ask in your own words',
    body: 'Type a question, attach a file, or use the text you just selected or copied. The ask box follows the stickman, and follow-ups remember the thread.',
    image: { src: '/img/ask.png', width: 860, height: 940, alt: 'Sticky’s ask box with a typed DNS question and File and Circle buttons.' },
    note: 'Writes in the language and style you ask for.',
  },
] as const

// Token use. Lines are backed by the app docs (architecture.md, settings-and-data.md, product-design.md)
// and by medians of real lessons in the owner's usage.jsonl (Dec 2026: 5 Haiku, 5 Sonnet). Keep it that way.
export const receipt = [
  { item: 'Sticky’s instructions', detail: 'the same every time, so they’re read from the prompt cache at a fraction of the price', cost: '≈7.3k cached' },
  { item: 'Your question + the page', detail: 'page text trimmed to about 1,100 tokens, not the whole page', cost: '≈1.7k new' },
  { item: 'A circled picture', detail: 'only the part you circled or glided over, never the full screen', cost: '1 small image' },
  { item: 'Sticky’s answer', detail: 'a short script of moves and bubbles, not video or images', cost: '≈800 out' },
  { item: 'Animation, moves and idle play', detail: 'drawn on your computer', cost: '0' },
  { item: 'Voice', detail: 'generated on your computer', cost: '0' },
  { item: 'Replaying a lesson', detail: 'from the local cache and My lessons', cost: '0' },
] as const

export const receiptTotal = { label: 'Typical lesson, Low model', value: '≈ $0.001' }

export const receiptNote =
  'Medians of real lessons logged by Sticky in December 2026: about $0.001 a lesson on Low, about $0.04 on Medium. Your numbers depend on the setting, the question and the content.'

export const tokenHabits = [
  { title: 'Follow-ups stay small', body: 'Threads carry a short summary of what came before, not the whole conversation.' },
  { title: 'Pick the effort per question', body: 'A slider sets Low, Medium or High. Quick facts don’t need the biggest model.' },
  { title: 'No pictures unless you ask', body: 'With the Whiteboard off, nothing extra is generated. Pictures follow the model slider: none on Low.' },
  { title: 'See what you spend', body: 'Settings shows usage and estimated cost for today and in total.' },
] as const

export const pace = [
  { title: 'Pause and ask again', body: 'Tap Sticky mid-lesson to pause and ask a follow-up. Close the box and the lesson carries on.' },
  { title: 'Brief or detailed', body: 'Pick Brief for the essentials or Detailed when you want the full story.' },
  { title: 'Your level, per subject', body: 'Be new to biology and an expert in law. Sticky keeps a learning level for each field, and you can edit it.' },
  { title: 'Replay without waiting', body: 'Saved lessons replay from “My lessons” without a new AI request.' },
] as const

export const privacy = [
  { title: 'Only what you point at', body: 'Circle or glide sends just that part. Step-by-step guidance sees only the one window you picked. Never your full screen.' },
  { title: 'Your lessons stay with you', body: 'Saved lessons, your learning levels and your threads are files on your computer. No Sticky account, no Sticky server.' },
  { title: 'Voice stays local', body: 'Voice is off by default. Turn it on and speech is generated on your machine after a one-time model download (about 326 MB).' },
] as const

export const faq = [
  { id: 'download', q: 'Can I download Sticky?', a: 'Not yet. Sticky is in development and there’s no packaged release.' },
  { id: 'what', q: 'What can I ask about?', a: 'Selected or copied text, a web page, a file, code, a PDF (there’s a built-in reader you can chat with), or anything you circle on screen.' },
  { id: 'cost', q: 'How much does a lesson cost?', a: 'Very little. Sticky asks the AI for a short script, not a video or images, and trims page text to about 1,100 tokens. A typical lesson on Low is about 800 output tokens, around a tenth of a cent; on Medium around 4 cents. Animation, voice and replays cost nothing.' },
  { id: 'platforms', q: 'Which computers does it run on?', a: 'Development builds run on macOS and Linux; testing on each is still in progress. On macOS, reading selected text may need Accessibility permission and Circle needs Screen Recording permission.' },
  { id: 'offline', q: 'Does it work offline?', a: 'New explanations need an internet connection. Voice works offline once downloaded, and saved lessons replay any time.' },
  { id: 'ai', q: 'Which AI does it use?', a: 'Sticky works with the Claude Code or Codex command-line tool, signed in with your own account, so your usage stays on your plan. Settings → AI can install either one for you.' },
  { id: 'character', q: 'Is the stickman from somewhere?', a: 'No. Sticky is an original character. Stick-figure animation inspired the style, not any existing character.' },
] as const

export const founders = [
  { name: 'Chinmay Singh', role: 'Cofounder', github: 'SinghChinmayy' },
  { name: 'Vaibhav Raghav', role: 'Cofounder', github: 'Vaibhavraghav108' },
] as const

export const credits = {
  heart: { text: 'Heart diagram in the video: ZooFari, CC BY-SA 3.0, via Wikimedia Commons', href: 'https://commons.wikimedia.org/wiki/File:Heart_diagram-en.svg' },
  author: { text: 'Made by Chinmay Singh', href: 'https://chinmaysingh.me' },
}
