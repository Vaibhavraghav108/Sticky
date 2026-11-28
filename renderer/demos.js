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

// Written in the same compact line format Claude produces.
export const TEXT_DEMOS = {
  hunter: `say who=me text="A bird is flying over the village..."
icon id=home kind=house at=880,430 label=home
+icon id=tree kind=tree at=560,470
icon id=bird kind=bird at=120,140
fly id=bird path="300,90 520,150 700,110"
spawn id=h at=me to=330,540 label=Hunter color=orange
icon id=gun kind=rifle holder=h
shock who=h text="!"
shoot who=h at=bird
fall id=bird to=640,540
say who=h text="Got it! Time to go home."
walk who=h to=bird
hold who=h item=bird
walk who=h to=home
pose who=me pose=shrug
say who=me text="Spot, aim, shoot, collect, go home: five steps."`,

  case: `say who=me text="Let's map what happened at 9 pm."
icon id=shop kind=shop at=860,330 label=shop size=1.3
spawn id=a at=430,540 label=A color=red
spawn id=b at=640,540 label=B color=blue
spawn id=c at=230,330 label="Witness C" color=green
+write id=t text="9:00 pm  argument" at=500,70
icon id=gun kind=pistol holder=a
set id=t text="9:02 pm  one shot"
shoot who=a at=b
fall who=b to=760,540 side=back
measure from=a to=b text="about 5 m"
arrow from=c to=a label="C sees A?" dashed=1
+arrow from=c to=b label="C sees B?" dashed=1
think who=c text="Did I see the gun, or only hear it?"
say who=me text="Key question: what could Witness C actually see?"`,
};

export const DEMO_ORDER = ['dns', 'recursion'];
