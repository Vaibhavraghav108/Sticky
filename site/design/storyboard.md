# Circle preview · How the heart works

**Length** · 42 seconds  
**Format** · 16:9, 1920 × 1080 master at 30 fps. Muted by default on the site.  
**Learning goal** · Follow blood through the right side of the heart, the lungs, and the left side of the heart to the aorta. See how valves keep it moving forward.

## Set and framing

Capture the real Sticky renderer playing a scripted Circle lesson over a fixed sample page. Use a purpose-made, labeled cutaway of a human heart with a small lung inset. The recording is marketing footage of an in-app animation. Keep the **Whiteboard** toggle off so the film shows the on-page Circle experience. Use the real character, crop outline, dim layer, speech bubble, and annotation primitives. Work from canned lesson data so timing and labels are reproducible.

- Put the page title **How does the heart work?** at the top. Place the diagram in the left two-thirds, the character and bubble in the right third. Keep copy, limbs, and marker heads at least 5% in from the edges. Preserve the placement and crop through the whole clip.
- Use a front-facing view with **Right atrium** and **Right ventricle** on the viewer’s left. Label **Left atrium**, **Left ventricle**, **Lungs**, and **Aorta** too. Place **Vena cava**, **Pulmonary artery**, and **Pulmonary veins** along their corresponding vessels. Use small inline pointers for the valve names as they become relevant, leaving their labels in the transcript.
- Set body labels in Inter, with paper and ink like the product captures. Keep speech in Patrick Hand. Aim for 48–56 px speech and 36–44 px labels in the 1920 px master. Keep the bubble to two or three short lines. Leave the bottom safe area available for closed captions.
- Use the app’s yellow-orange selection outline. Use blue `#2D6093` and brick red `#AD4137` for the two blood oxygen states. Pair the colors with **Oxygen-poor** and **Oxygen-rich**, arrows that point in the direction of travel, and numbered stops. The colors are diagram conventions.
- Number the lesson stops in a single sequence. **1** Right atrium · **2** Right ventricle · **3** Lungs · **4** Left atrium · **5** Left ventricle · **6** Aorta. Keep finished stops legible and give the active one a stronger outline.
- Glide arrowheads along the vessel centerline through bends. Use a single small local pulse of outline weight or fill at each highlighted chamber. Time ventricle contractions to the outflow segments. Keep all labels fixed and keep the camera still. The clip follows one route for teaching, with timing stretched to make each step readable.

## Scene list

The speech bubble and optional narration use the same lines. Use those lines verbatim for the WebVTT track if the clip has narration. The action column also supplies the visual description for the site transcript.

| Time | Beat | Sticky’s speech and optional captions | On-screen action |
| --- | --- | --- | --- |
| **00:00–00:04** | Circle the diagram | “Let’s follow the blood through the heart.” | A short real Circle gesture closes around the heart and lung inset. The page dims outside the crop. Sticky points into the selected region. Pause briefly on the full labeled diagram before starting the flow. |
| **00:04–00:10** | Enter the right heart | “From the body, blood enters the right atrium and fills the right ventricle.” | Add **1** beside the right atrium. A blue arrow glides in through the vena cava. Pulse the atrium as the arrow passes through the open **Tricuspid valve**. Add **2** beside the right ventricle as it fills. Close the tricuspid valve before the ventricle pumps. |
| **00:10–00:16** | Pump to the lungs | “The right ventricle pumps blood to the lungs.” | Pulse the right ventricle once on the word “pumps.” Cue **Pulmonary valve**. Its opening coincides with a blue arrow gliding out of the ventricle along the pulmonary artery. Add **3** at the lungs. The pulmonary valve closes after outflow. |
| **00:16–00:22** | Pick up oxygen and return | “Blood picks up oxygen and returns to the left atrium.” | Highlight the lung inset. Blue arrows arrive and red arrows leave along the pulmonary veins. Keep both oxygen-state labels in view. Add **4** as the red flow enters the left atrium. |
| **00:22–00:28** | Fill the left ventricle | “The mitral valve lets blood into the left ventricle.” | Pulse the left atrium lightly. Cue **Mitral valve**, then glide an arrow down through the open valve. Add **5** beside the filling left ventricle. Show the mitral valve closing before the pumping beat. |
| **00:28–00:35** | Pump through the aorta | “The left ventricle pumps blood through the aorta to the body.” | Pulse the left ventricle once. Cue **Aortic valve** as it opens. Run red arrowheads up the aortic arch and out toward a **To the body** label. Add **6** on the aorta. Close the aortic valve after outflow. |
| **00:35–00:42** | Recap and loop | “Valves keep blood moving one way. To the lungs, then out to the body.” | Hold all six marks. Trace the two legs in order, blue toward the lungs and red through the aorta. Give the viewer a still read of the full route, then clear the marks and flow in the final half-second. Keep the paper, title, and underlying diagram aligned with the first frame for the loop. |

Use small drawn valve indicators to show open and closed states. If the current in-app annotation palette can only outline and point to valve flaps in the source illustration, use those cues and clear flow direction instead of adding a new app interaction or implying that the source image itself moves. Diagram and timing follow [NHLBI’s blood-flow overview](https://www.nhlbi.nih.gov/health/heart/blood-flow) and [heartbeat explanation](https://www.nhlbi.nih.gov/health/heart/heart-beats).

## Poster and handoff

- **Poster** · Use the recap composition with the settled yellow circle, six numbered marks, fixed directional arrows, and Sticky’s opening bubble, “Let’s follow the blood through the heart.” Keep the large page title and the labels visible. The [mockup](mockup.html#preview) contains an illustrated still showing the intended crop and balance.
- **Exports** · Provide a 16:9 WebP poster and MP4 (H.264) fallback. A VP9 WebM and a smaller encode for mobile can use the same crop. Export one optional narration track with no music under the bubbles and a corresponding `en.vtt`. A silent capture with legible bubbles can ship with the text transcript.
- **Transcript** · Publish the scene list as timestamps, quoted speech, and concise visible-action notes in the video Dialog’s Transcript tab. The route reads in order without relying on color or motion.
- **Review** · Check the muted loop, every valve transition, the end-to-start cut, and the poster at phone width. Confirm that the expanded view and transcript work for details too small to read in the inline player.
