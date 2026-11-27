// Hand-written lesson scripts. Later, Claude / Codex will generate scripts in
// exactly this format. Coordinates are stage units (1000 x 600); the main
// stickman is always "me" and starts at [90, 540].

export const DEMOS = {
  dns: [
    { do: 'say', who: 'me', text: 'You typed google.com... but computers only understand numbers!' },
    { do: 'icon', id: 'laptop', kind: 'laptop', at: [130, 330], label: 'your laptop', who: 'me' },
    { do: 'write', who: 'me', id: 'q', text: 'google.com = ?', at: [330, 250] },
    { do: 'spawn', id: 'dns', at: [870, 540], label: 'DNS', color: 'blue' },
    { do: 'icon', id: 'book', kind: 'book', at: [850, 330], label: 'phonebook' },
    { do: 'say', who: 'dns', text: "I'm DNS. I keep the internet's phonebook." },
    { do: 'pickup', who: 'me', item: 'q' },
    { do: 'throw', who: 'me', to: 'dns' },
    { do: 'say', who: 'dns', text: 'google.com? Let me look it up...', pose: 'think' },
    { do: 'drop', who: 'dns', at: [700, 470] },
    { do: 'walk', who: 'dns', to: 'book' },
    { do: 'highlight', target: 'book' },
    { do: 'token', id: 'ip', text: '142.250.1.1', holder: 'dns' },
    { do: 'remove', id: 'q' },
    { do: 'throw', who: 'dns', to: 'me' },
    { do: 'say', who: 'me', text: 'Got the address!' },
    { do: 'icon', id: 'srv', kind: 'server', at: [520, 120], label: 'google server' },
    { do: 'arrow', from: 'laptop', to: 'srv', label: 'connect to 142.250.1.1', bend: 0.2 },
    { do: 'pose', who: 'me', pose: 'cheer', ms: 700 },
    { do: 'say', who: 'me', text: 'Names are for humans. DNS turns them into numbers for computers.' },
  ],

  recursion: [
    { do: 'write', id: 'code', text: 'fact(n) = n × fact(n-1)      fact(1) = 1', at: [500, 60], size: 28 },
    { do: 'box', id: 'f3', at: [200, 200], label: 'fact(3)', value: '?', who: 'me' },
    { do: 'say', who: 'me', text: "I'm fact(3). To finish, I need fact(2) first. Helper!" },
    { do: 'spawn', id: 'h2', at: 'me', to: [470, 540], label: 'fact(2)', color: 'orange' },
    { do: 'box', id: 'f2', at: [500, 280], label: 'fact(2)', value: '?', who: 'h2' },
    { do: 'say', who: 'h2', text: 'And I need fact(1)... another helper!' },
    { do: 'spawn', id: 'h1', at: 'h2', to: [760, 540], label: 'fact(1)', color: 'green' },
    { do: 'box', id: 'f1', at: [800, 360], label: 'fact(1)', value: '?', who: 'h1' },
    { do: 'say', who: 'h1', text: 'fact(1) is just 1. Base case, easy!' },
    { do: 'token', id: 'v1', text: '1', holder: 'h1' },
    { do: 'drop', who: 'h1', into: 'f1' },
    { do: 'say', who: 'h2', text: 'Now I can finish: 2 × 1 = 2' },
    { do: 'pickup', who: 'h2', item: 'v1' },
    { do: 'set', id: 'v1', text: '2' },
    { do: 'drop', who: 'h2', into: 'f2' },
    { do: 'despawn', id: 'h1' },
    { do: 'say', who: 'me', text: 'My turn: 3 × 2 = 6' },
    { do: 'pickup', who: 'me', item: 'v1' },
    { do: 'set', id: 'v1', text: '6' },
    { do: 'drop', who: 'me', into: 'f3' },
    { do: 'despawn', id: 'h2' },
    { do: 'circle', target: 'f3' },
    { do: 'pose', who: 'me', pose: 'cheer', ms: 700 },
    { do: 'say', who: 'me', text: 'Each call waits for the one below it, then answers back up the chain.' },
  ],
};

export const DEMO_ORDER = ['dns', 'recursion'];
