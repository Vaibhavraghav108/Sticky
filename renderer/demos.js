// Hand-written lesson scripts. Later, Claude / Codex will generate scripts in
// exactly this format. Coordinates are stage units (1000 x 600); the main
// stickman is always "me" and starts at [90, 540].

export const DEMOS = {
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
  // DNS, rebuilt (owner: "it uses very few objects; show how it checks inside the
  // phonebook"): every scene has the full chain, the phonebook opens into a
  // table and DNS checks it row by row, and there is a recap.
  dns: `title text="1. Names vs numbers"
icon id=laptop kind=laptop at=170,330 label="Mia's laptop"
icon id=house kind=house at=800,300 label="a house"
token id=addr text="12 Oak Street" below=house
say who=me text="To visit a house, you need its address."
highlight target=addr
write id=q text="google.com" above=laptop who=me
say who=me text="Computers are the same. But Mia typed a name, not an address!"
title text="2. Ask the phonebook"
icon id=laptop kind=laptop at=130,330 label="Mia's laptop"
icon id=router kind=router at=400,200 label="router: the door out"
spawn id=dns at=640,540 label="DNS: the phonebook keeper" color=blue
+icon id=book kind=book at=640,330 label="DNS phonebook"
arrow from=laptop to=router label="asks"
arrow from=router to=dns label="passes on"
send item=q text="google.com = ?" from=laptop via=router to=dns
say who=dns text="Let me look inside my phonebook."
table id=pages from=book head="name, number" rows="wikipedia.org=208.80.154.224; youtube.com=142.250.72.14; amazon.com=205.251.242.103; google.com=142.250.1.1; bbc.co.uk=151.101.0.81"
closeup target=pages ids=dns
lookup who=dns in=pages key=google.com id=ip
say who=dns text="Found it! google.com is 142.250.1.1"
wide
send item=ip via=router to=laptop
say who=me text="Now Mia's laptop knows the address!"
title text="3. Go to the address"
icon id=laptop kind=laptop at=150,420 label="Mia's laptop"
token id=ip text=142.250.1.1 holder=laptop
icon id=srv kind=server at=780,200 label="google's computer: 142.250.1.1"
arrow from=laptop to=srv label="connects to 142.250.1.1"
send item=hello text="hello! send the page" from=laptop to=srv
icon id=page kind=browser below=srv label="google's page"
send item=page from=srv to=laptop
pose who=me pose=cheer
title text="4. Recap"
icon id=laptop kind=laptop at=130,330 label="1. Mia types a name"
icon id=book kind=book at=480,200 label="2. DNS finds the number"
icon id=srv kind=server at=840,330 label="3. go to that number"
arrow from=laptop to=book label="name"
arrow from=book to=srv label="number"
send item=trip text="google.com" from=laptop via=book to=srv
say who=me text="DNS turns names people like into numbers computers use."`,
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
